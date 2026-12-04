"""G。下架权限。"""

import asyncio
import json
from datetime import datetime, timezone

import pytest
from app import items, notify, reports
from app.api.deps import require_user
from app.auth import require_admin
from app.errors import Forbidden, ValidationError, VersionConflict
from app.idempotency import _reset as reset_idempotency
from app.main import app
from app.schemas import ItemCreate, User


@pytest.fixture(autouse=True)
def isolated():
    items.ITEMS.clear()
    items._SEQ.clear()
    notify._NOTIFICATIONS.clear()
    reports.REPORTS.clear()
    reports.CLOSE_NOTES.clear()
    reset_idempotency()
    previous = app.dependency_overrides.copy()
    app.dependency_overrides.clear()
    yield
    app.dependency_overrides.clear()
    app.dependency_overrides.update(previous)


def _user(user_id: str, role: str = "user") -> User:
    return User(id=user_id, student_no=user_id, nickname=user_id, role=role)


def _open_item(owner: str):
    today = datetime.now(timezone.utc).date().isoformat()
    item = items.create_item(
        _user(owner),
        ItemCreate(
            type="lost",
            request_id=f"create-{owner}",
            category="keys",
            occurred_on=today,
            day_part="afternoon",
            visited_places=["dorm"],
        ),
    )
    return items.publish_item(_user(owner), item.id, item.version)


def test_normal_user_cannot_takedown() -> None:
    """普通用户下架会被拒绝。"""
    item = _open_item("owner")
    with pytest.raises(Forbidden):
        reports.takedown(_user("owner"), item.id, item.version, "不该由我下架")
    with pytest.raises(Forbidden):
        require_admin(_user("owner"))
    assert items.ITEMS[item.id].status == "open"
    assert items.ITEMS[item.id].version == item.version


def test_takedown_closes_item_reports_and_notifies_the_owner() -> None:
    item = _open_item("owner")
    other = reports.create(_user("other"), item.id, "疑似辱骂")
    second = reports.create(_user("third"), item.id, "重复张贴")
    unrelated_item = _open_item("third")
    kept = reports.create(_user("owner"), unrelated_item.id, "这条不该被一起关")

    version = item.version
    closed = reports.takedown(_user("admin", "admin"), item.id, version, "内容不当，已下架")

    assert closed.status == "closed"
    assert closed.version == version + 1
    assert reports.REPORTS[other.id].status == "closed"
    assert reports.REPORTS[second.id].status == "closed"
    assert reports.CLOSE_NOTES[other.id] == "内容不当，已下架"
    assert reports.REPORTS[other.id].reason == "疑似辱骂"
    assert reports.REPORTS[kept.id].status == "open"
    assert reports.list_open(_user("admin", "admin"))[0].id == kept.id
    notice = notify.list_for("owner")[1][0]
    assert notice.type == "item_taken_down"
    assert notice.lost_item_id == item.id
    with pytest.raises(ValidationError):
        reports.create(_user("owner"), item.id, "自己的物品")
    with pytest.raises(VersionConflict):
        reports.takedown(_user("admin", "admin"), unrelated_item.id, 1, "版本过期")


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
    return status, json.loads(raw) if raw else {}


def test_takedown_route_rejects_anonymous_and_normal_users() -> None:
    item = _open_item("owner")
    payload = {"version": item.version, "request_id": "down-1", "reason": "违规内容"}
    status, body = _post(f"/api/v1/admin/items/{item.id}/takedown", payload, None)
    assert status == 401
    assert body["error"]["code"] == "unauthenticated"

    status, body = _post(f"/api/v1/admin/items/{item.id}/takedown", payload, _user("owner"))
    assert status == 403
    assert body["error"]["code"] == "forbidden"
    assert items.ITEMS[item.id].status == "open"

    status, body = _post(
        f"/api/v1/admin/items/{item.id}/takedown",
        payload,
        _user("admin", "admin"),
    )
    assert status == 200
    assert body["status"] == "closed"
    assert "owner_id" not in body
