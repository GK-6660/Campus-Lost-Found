"""G。已找回只有一条能成功。"""

import asyncio
import json
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone

import pytest
from app import claims, items, match, notify
from app.api.deps import require_user
from app.errors import Forbidden, FoundAlreadyReturned, InvalidState
from app.idempotency import _reset as reset_idempotency
from app.main import app
from app.schemas import ItemCreate, User


@pytest.fixture(autouse=True)
def isolated():
    items.ITEMS.clear()
    items._SEQ.clear()
    match.MATCHES.clear()
    notify._NOTIFICATIONS.clear()
    claims.CLAIMS.clear()
    reset_idempotency()
    previous = app.dependency_overrides.copy()
    app.dependency_overrides.clear()
    yield
    app.dependency_overrides.clear()
    app.dependency_overrides.update(previous)


def _user(user_id: str) -> User:
    return User(id=user_id, student_no=user_id, nickname=user_id, role="user")


def _open(owner: str, kind: str):
    today = datetime.now(timezone.utc).date().isoformat()
    item = items.create_item(
        _user(owner),
        ItemCreate(
            type=kind,
            request_id=f"create-{owner}-{kind}",
            category="earphones",
            color="black",
            occurred_on=today,
            day_part="morning",
            visited_places=["library"] if kind == "lost" else None,
            found_place="library" if kind == "found" else None,
        ),
    )
    return items.publish_item(_user(owner), item.id, item.version)


def test_only_one_returned_claim_succeeds() -> None:
    """两个人同时对同一条拾获点已找回，只有一个成功。"""
    lost_a = _open("owner-a", "lost")
    lost_b = _open("owner-b", "lost")
    found = _open("finder", "found")
    notify._NOTIFICATIONS.clear()

    outcomes: list[object] = []

    def attempt(owner: str, lost_id: str) -> None:
        try:
            outcomes.append(claims.submit_claim(_user(owner), lost_id, found.id, "returned"))
        except FoundAlreadyReturned as exc:
            outcomes.append(exc)

    with ThreadPoolExecutor(max_workers=2) as pool:
        list(pool.map(attempt, ["owner-a", "owner-b"], [lost_a.id, lost_b.id]))

    wins = [row for row in outcomes if not isinstance(row, FoundAlreadyReturned)]
    losses = [row for row in outcomes if isinstance(row, FoundAlreadyReturned)]
    assert len(wins) == 1
    assert len(losses) == 1
    assert items.ITEMS[found.id].status == "returned"
    winner_lost = wins[0].lost_item_id
    loser_lost = lost_b.id if winner_lost == lost_a.id else lost_a.id
    assert items.ITEMS[winner_lost].status == "returned"
    assert items.ITEMS[loser_lost].status == "open"
    assert match.MATCHES == {}
    assert notify.list_for("finder")[0] == 1
    assert notify.list_for("finder")[1][0].type == "found_returned"
    loser = "owner-b" if winner_lost == lost_a.id else "owner-a"
    winner = "owner-a" if winner_lost == lost_a.id else "owner-b"
    assert any(row.type == "found_returned" for row in notify.list_for(loser)[1])
    assert all(row.type != "found_returned" for row in notify.list_for(winner)[1])


def test_not_found_keeps_items_open_and_replays_the_same_pair() -> None:
    lost = _open("owner", "lost")
    found = _open("finder", "found")
    first = claims.submit_claim(_user("owner"), lost.id, found.id, "not_found")
    second = claims.submit_claim(_user("owner"), lost.id, found.id, "not_found")
    assert first.id == second.id
    assert len(claims.CLAIMS) == 1
    assert items.ITEMS[lost.id].status == "open"
    assert items.ITEMS[found.id].status == "open"
    assert items.ITEMS[lost.id].version == lost.version
    assert items.ITEMS[found.id].version == found.version


def test_claim_rejects_the_wrong_owner_and_a_closed_item() -> None:
    lost = _open("owner", "lost")
    found = _open("finder", "found")
    with pytest.raises(Forbidden):
        claims.submit_claim(_user("finder"), lost.id, found.id, "returned")
    items.mark_closed(found)
    with pytest.raises(InvalidState):
        claims.submit_claim(_user("owner"), lost.id, found.id, "not_found")


def _post(path: str, payload: dict, user: User | None) -> tuple[int, dict]:
    body = json.dumps(payload).encode()
    headers = [
        (b"host", b"testserver"),
        (b"content-type", b"application/json"),
        (b"content-length", str(len(body)).encode()),
    ]
    if user is not None:
        app.dependency_overrides[require_user] = lambda: user
    messages: list[dict] = []

    async def receive():
        return {"type": "http.request", "body": body, "more_body": False}

    async def send(message):
        messages.append(message)

    scope = dict(
        type="http",
        asgi={"version": "3.0"},
        http_version="1.1",
        method="POST",
        scheme="http",
        path=path,
        raw_path=path.encode(),
        query_string=b"",
        root_path="",
        headers=headers,
        client=("127.0.0.1", 1),
        server=("testserver", 80),
    )
    try:
        asyncio.run(app(scope, receive, send))
    finally:
        app.dependency_overrides.pop(require_user, None)
    status = next(
        message["status"] for message in messages if message["type"] == "http.response.start"
    )
    raw = b"".join(message.get("body", b"") for message in messages)
    return status, json.loads(raw)


def test_route_returns_found_already_returned_and_replays_request_id() -> None:
    lost = _open("owner", "lost")
    other = _open("other", "lost")
    found = _open("finder", "found")
    payload = {
        "lost_item_id": lost.id,
        "found_item_id": found.id,
        "result": "returned",
        "request_id": "claim-1",
    }
    status, body = _post("/api/v1/claims", payload, _user("owner"))
    assert status == 201
    assert body["result"] == "returned"
    again, replay = _post("/api/v1/claims", payload, _user("owner"))
    assert again == 201
    assert replay["id"] == body["id"]
    assert len(claims.CLAIMS) == 1

    status, body = _post(
        "/api/v1/claims",
        {
            "lost_item_id": other.id,
            "found_item_id": found.id,
            "result": "returned",
            "request_id": "claim-2",
        },
        _user("other"),
    )
    assert status == 409
    assert body["error"]["code"] == "found_already_returned"

    status, body = _post("/api/v1/claims", payload, None)
    assert status == 401
    assert body["error"]["code"] == "unauthenticated"
