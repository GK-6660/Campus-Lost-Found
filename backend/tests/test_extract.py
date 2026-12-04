"""G。没有模型密钥时仍能手填后匹配。"""

import asyncio
import base64
import json
from datetime import datetime, timezone

import pytest
from app import extract, files, items, match, notify
from app.api.deps import require_user
from app.errors import NotFound
from app.main import app
from app.schemas import ItemCreate, ItemPatch, User

PNG = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="
)


@pytest.fixture(autouse=True)
def isolated(monkeypatch: pytest.MonkeyPatch):
    items.ITEMS.clear()
    items._SEQ.clear()
    files.FILES.clear()
    match.MATCHES.clear()
    notify._NOTIFICATIONS.clear()
    extract.JOBS.clear()
    for env_name in (
        extract._KEY_ENV,
        extract._BASE_ENV,
        extract._MODEL_ENV,
        extract._URL_ENV,
    ):
        monkeypatch.delenv(env_name, raising=False)
    previous = app.dependency_overrides.copy()
    app.dependency_overrides.clear()
    yield
    app.dependency_overrides.clear()
    app.dependency_overrides.update(previous)


def _user(user_id: str) -> User:
    return User(id=user_id, student_no=user_id, nickname=user_id, role="user")


def _item(owner: str, kind: str, image_id: str | None = None, **fields):
    today = datetime.now(timezone.utc).date().isoformat()
    values = dict(
        type=kind,
        occurred_on=today,
        day_part="morning",
        visited_places=["library"] if kind == "lost" else None,
        found_place="library" if kind == "found" else None,
        image_id=image_id,
    )
    values.update(fields)
    return items.create_item(
        _user(owner), ItemCreate(request_id=f"create-{owner}-{kind}", **values)
    )


def _sync_threads(monkeypatch: pytest.MonkeyPatch) -> None:
    class _Now:
        def __init__(self, target, args=(), daemon=None):
            self._target = target
            self._args = args

        def start(self) -> None:
            self._target(*self._args)

    monkeypatch.setattr(extract.threading, "Thread", _Now)


def test_missing_model_key_fails_job_for_manual_entry() -> None:
    """没有密钥时识别任务直接失败，手填类别和颜色后仍能产生候选。"""
    saved = files.save_redacted_image("finder", PNG, "image/png")
    lost = items.publish_item(
        _user("owner"),
        _item("owner", "lost", category="earphones", color="black").id,
        1,
    )
    found = items.publish_item(
        _user("finder"),
        _item("finder", "found", image_id=saved.id).id,
        1,
    )

    job = extract.get_job(_user("finder"), found.job_id or "")
    assert job.status == "failed"
    assert job.error_code == "no_model"
    assert job.prompt_version == "tags-v1"
    assert match.list_matches(_user("owner"), lost.id) == []

    updated = items.update_item(
        _user("finder"),
        found.id,
        found.version,
        ItemPatch(
            version=found.version,
            request_id="fill-tags",
            category="earphones",
            color="black",
            confirm_tags=True,
        ),
    )
    assert updated.category == "earphones"
    assert any(tag.source == "user" and tag.confirmed for tag in updated.tags)
    assert len(match.list_matches(_user("owner"), lost.id)) == 1


def test_model_result_writes_unconfirmed_tags_without_brand(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """模型只写未确认的类别和颜色，响应里的品牌不得写入物品。"""
    monkeypatch.setenv(extract._KEY_ENV, "test-key")
    monkeypatch.setenv(extract._URL_ENV, "http://model.test/extract")
    _sync_threads(monkeypatch)

    def fake_urlopen(request, timeout=None):
        assert timeout == extract.MODEL_TIMEOUT_SECONDS
        assert request.get_header("Authorization") == "Bearer test-key"

        class _Response:
            def read(self) -> bytes:
                return json.dumps(
                    {"category": "earphones", "color": "black", "brand": "Apple"}
                ).encode()

            def __enter__(self):
                return self

            def __exit__(self, *_args) -> bool:
                return False

        return _Response()

    monkeypatch.setattr(extract.urllib.request, "urlopen", fake_urlopen)
    saved = files.save_redacted_image("finder", PNG, "image/png")
    found = items.publish_item(
        _user("finder"),
        _item("finder", "found", image_id=saved.id, brand="Kept").id,
        1,
    )

    job = extract.get_job(_user("finder"), found.job_id or "")
    assert job.status == "succeeded"
    assert job.error_code is None
    stored = items.ITEMS[found.id]
    assert stored.brand == "Kept"
    tags = {tag.key: tag for tag in stored.tags}
    assert tags["category"].value == "earphones"
    assert tags["category"].source == "model"
    assert tags["category"].confirmed is False
    assert tags["color"].confirmed is False
    assert match.MATCHES == {}


def test_model_timeout_fails_the_job(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv(extract._KEY_ENV, "test-key")
    monkeypatch.setenv(extract._URL_ENV, "http://model.test/extract")
    _sync_threads(monkeypatch)

    def fake_urlopen(_request, timeout=None):
        assert timeout == 20
        raise TimeoutError()

    monkeypatch.setattr(extract.urllib.request, "urlopen", fake_urlopen)
    saved = files.save_redacted_image("finder", PNG, "image/png")
    found = items.publish_item(
        _user("finder"),
        _item("finder", "found", image_id=saved.id).id,
        1,
    )
    job = extract.get_job(_user("finder"), found.job_id or "")
    assert job.status == "failed"
    assert job.error_code == "timeout"
    assert items.ITEMS[found.id].tags == []


def _openai_env(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv(extract._KEY_ENV, "test-key")
    monkeypatch.setenv(extract._BASE_ENV, "http://gateway.test/v1")
    monkeypatch.setenv(extract._MODEL_ENV, "vision-test")


def test_openai_compatible_request_and_tags(monkeypatch: pytest.MonkeyPatch) -> None:
    """OpenAI 兼容接口：图文 data URL、JSON 输出、只写未确认标签。"""
    _openai_env(monkeypatch)
    _sync_threads(monkeypatch)
    captured: dict = {}

    def fake_urlopen(request, timeout=None):
        assert timeout == extract.MODEL_TIMEOUT_SECONDS
        captured["url"] = request.full_url
        captured["authorization"] = request.get_header("Authorization")
        captured["body"] = json.loads(request.data.decode())

        class _Response:
            def read(self) -> bytes:
                content = json.dumps({"category": "earphones", "color": "BLACK"})
                return json.dumps(
                    {"choices": [{"message": {"content": content}}]}
                ).encode()

            def __enter__(self):
                return self

            def __exit__(self, *_args) -> bool:
                return False

        return _Response()

    monkeypatch.setattr(extract.urllib.request, "urlopen", fake_urlopen)
    saved = files.save_redacted_image("finder", PNG, "image/png")
    found = items.publish_item(
        _user("finder"),
        _item("finder", "found", image_id=saved.id, brand="Kept").id,
        1,
    )

    job = extract.get_job(_user("finder"), found.job_id or "")
    assert job.status == "succeeded"
    assert job.error_code is None
    assert captured["url"] == "http://gateway.test/v1/chat/completions"
    assert captured["authorization"] == "Bearer test-key"

    body = captured["body"]
    assert body["model"] == "vision-test"
    assert body["temperature"] == 0
    parts = body["messages"][0]["content"]
    assert parts[0]["type"] == "text"
    assert "earphones" in parts[0]["text"]
    assert parts[1]["type"] == "image_url"
    assert parts[1]["image_url"]["url"].startswith("data:image/png;base64,")

    stored = items.ITEMS[found.id]
    assert stored.brand == "Kept"
    tags = {tag.key: tag for tag in stored.tags}
    assert tags["category"].value == "earphones"
    assert tags["color"].value == "black"
    assert tags["category"].source == "model"
    assert tags["category"].confirmed is False
    assert match.MATCHES == {}


def test_openai_rejected_key_fails_as_no_model(monkeypatch: pytest.MonkeyPatch) -> None:
    _openai_env(monkeypatch)
    _sync_threads(monkeypatch)

    def fake_urlopen(request, timeout=None):
        raise extract.urllib.error.HTTPError(request.full_url, 401, "Unauthorized", None, None)

    monkeypatch.setattr(extract.urllib.request, "urlopen", fake_urlopen)
    saved = files.save_redacted_image("finder", PNG, "image/png")
    found = items.publish_item(
        _user("finder"),
        _item("finder", "found", image_id=saved.id).id,
        1,
    )
    job = extract.get_job(_user("finder"), found.job_id or "")
    assert job.status == "failed"
    assert job.error_code == "no_model"
    assert items.ITEMS[found.id].tags == []


def test_openai_malformed_content_fails_as_timeout(monkeypatch: pytest.MonkeyPatch) -> None:
    _openai_env(monkeypatch)
    _sync_threads(monkeypatch)

    def fake_urlopen(_request, timeout=None):
        class _Response:
            def read(self) -> bytes:
                return json.dumps(
                    {"choices": [{"message": {"content": "not json"}}]}
                ).encode()

            def __enter__(self):
                return self

            def __exit__(self, *_args) -> bool:
                return False

        return _Response()

    monkeypatch.setattr(extract.urllib.request, "urlopen", fake_urlopen)
    saved = files.save_redacted_image("finder", PNG, "image/png")
    found = items.publish_item(
        _user("finder"),
        _item("finder", "found", image_id=saved.id).id,
        1,
    )
    job = extract.get_job(_user("finder"), found.job_id or "")
    assert job.status == "failed"
    assert job.error_code == "timeout"
    assert items.ITEMS[found.id].tags == []


def test_job_is_visible_only_to_the_item_owner() -> None:
    saved = files.save_redacted_image("finder", PNG, "image/png")
    found = items.publish_item(
        _user("finder"),
        _item("finder", "found", image_id=saved.id).id,
        1,
    )
    with pytest.raises(NotFound):
        extract.get_job(_user("owner"), found.job_id or "")
    with pytest.raises(NotFound):
        extract.get_job(_user("finder"), "missing")


def _request(method: str, path: str, user: User | None = None) -> tuple[int, dict]:
    if user is not None:
        app.dependency_overrides[require_user] = lambda: user
    messages: list[dict] = []

    async def receive():
        return {"type": "http.request", "body": b"", "more_body": False}

    async def send(message):
        messages.append(message)

    scope = dict(
        type="http",
        asgi={"version": "3.0"},
        http_version="1.1",
        method=method,
        scheme="http",
        path=path,
        raw_path=path.encode(),
        query_string=b"",
        root_path="",
        headers=[],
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
    body = b"".join(message.get("body", b"") for message in messages)
    return status, json.loads(body)


def test_job_route_requires_login_and_returns_the_job() -> None:
    saved = files.save_redacted_image("finder", PNG, "image/png")
    found = items.publish_item(
        _user("finder"),
        _item("finder", "found", image_id=saved.id).id,
        1,
    )
    status, body = _request("GET", f"/api/v1/jobs/{found.job_id}")
    assert status == 401
    assert body["error"]["code"] == "unauthenticated"
    status, body = _request("GET", f"/api/v1/jobs/{found.job_id}", _user("finder"))
    assert status == 200
    assert body["status"] == "failed"
    assert body["error_code"] == "no_model"
