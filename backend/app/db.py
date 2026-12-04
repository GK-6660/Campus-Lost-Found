"""把进程内数据落到 SQLite，重启后账号、密码哈希和失物信息还在。

业务仍先改内存里的表，写请求成功后再整库快照。这样现有模块不用改成 SQL。
库文件默认在 backend/data/clf.sqlite3，可用 CLF_DATABASE 改位置。
直接改这个文件时要先停 clf-backend，否则下一次写请求会用内存里的旧数据覆盖回去。
"""

from __future__ import annotations

import json
import logging
import os
import sqlite3
import threading
from itertools import count
from pathlib import Path

from pydantic import BaseModel

from app.schemas import Claim, Item, Job, Notification, Report, Score, StoredFile, User

log = logging.getLogger("clf.db")

DATABASE_PATH = Path(
    os.environ.get("CLF_DATABASE", "")
    or Path(__file__).resolve().parents[1] / "data" / "clf.sqlite3"
)

_LOCK = threading.Lock()
_CONN: sqlite3.Connection | None = None

_SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    student_no TEXT NOT NULL UNIQUE,
    nickname TEXT NOT NULL,
    role TEXT NOT NULL,
    password_hash TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS items (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL,
    type TEXT NOT NULL,
    status TEXT NOT NULL,
    version INTEGER NOT NULL,
    category TEXT,
    color TEXT,
    brand TEXT,
    description TEXT,
    occurred_on TEXT,
    day_part TEXT,
    visited_places TEXT,
    places_ordered INTEGER,
    found_place TEXT,
    place_note TEXT,
    subscribe_matches INTEGER,
    image_id TEXT,
    tags TEXT NOT NULL,
    job_id TEXT,
    expires_on TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    seq INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS files (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL,
    mime TEXT NOT NULL,
    created_at TEXT NOT NULL,
    data BLOB NOT NULL
);
CREATE TABLE IF NOT EXISTS matches (
    lost_item_id TEXT NOT NULL,
    found_item_id TEXT NOT NULL,
    id TEXT NOT NULL,
    score_json TEXT NOT NULL,
    PRIMARY KEY (lost_item_id, found_item_id)
);
CREATE TABLE IF NOT EXISTS claims (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    lost_item_id TEXT NOT NULL,
    found_item_id TEXT NOT NULL,
    result TEXT NOT NULL,
    created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS notifications (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    type TEXT NOT NULL,
    read INTEGER NOT NULL,
    lost_item_id TEXT,
    found_item_id TEXT,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS reports (
    id TEXT PRIMARY KEY,
    item_id TEXT NOT NULL,
    reason TEXT NOT NULL,
    created_at TEXT NOT NULL,
    status TEXT NOT NULL,
    close_note TEXT
);
CREATE TABLE IF NOT EXISTS jobs (
    id TEXT PRIMARY KEY,
    item_id TEXT NOT NULL,
    status TEXT NOT NULL,
    error_code TEXT,
    prompt_version TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS idempotency (
    scope_id TEXT NOT NULL,
    request_id TEXT NOT NULL,
    payload TEXT NOT NULL,
    PRIMARY KEY (scope_id, request_id)
);
"""

_MODELS: dict[str, type[BaseModel]] = {
    "User": User,
    "Item": Item,
    "StoredFile": StoredFile,
    "Report": Report,
    "Claim": Claim,
    "Notification": Notification,
    "Job": Job,
    "Score": Score,
}


def init_db() -> None:
    """建库并装回上次的账号、物品和相关记录。进程启动时调用一次。"""
    global _CONN
    DATABASE_PATH.parent.mkdir(parents=True, exist_ok=True)
    with _LOCK:
        _CONN = sqlite3.connect(DATABASE_PATH, timeout=30, check_same_thread=False)
        _CONN.row_factory = sqlite3.Row
        _CONN.execute("PRAGMA journal_mode=WAL")
        _CONN.execute("PRAGMA busy_timeout=5000")
        _CONN.executescript(_SCHEMA)
        _CONN.commit()
        _load_unlocked()


def save_state() -> None:
    """把当前内存快照写入数据库。调用方应在业务成功之后调用。"""
    with _LOCK:
        if _CONN is None:
            return
        _save_unlocked()


def _flag(value: bool | None) -> int | None:
    if value is None:
        return None
    return 1 if value else 0


def _bool(value: int | None) -> bool | None:
    if value is None:
        return None
    return bool(value)


def _dump_model(value: BaseModel) -> str:
    data = value.model_dump(mode="json")
    if isinstance(value, Item):
        data["owner_id"] = value.owner_id
    return json.dumps({"kind": type(value).__name__, "data": data}, ensure_ascii=False)


def _load_model(payload: str) -> object:
    body = json.loads(payload)
    kind = body.get("kind")
    data = body.get("data")
    model = _MODELS.get(kind)
    if model is None:
        return data
    return model.model_validate(data)


def _clear_memory() -> None:
    from app import auth, claims, extract, files, idempotency, match, notify, reports
    from app import items as items_mod

    auth._reset()
    items_mod.ITEMS.clear()
    items_mod._SEQ.clear()
    files.FILES.clear()
    files.MATCHES.clear()
    match.MATCHES.clear()
    claims.CLAIMS.clear()
    notify._NOTIFICATIONS.clear()
    reports.REPORTS.clear()
    reports.CLOSE_NOTES.clear()
    extract.JOBS.clear()
    idempotency._reset()


def _load_unlocked() -> None:
    from app import auth, claims, extract, files, idempotency, match, notify, reports
    from app import items as items_mod
    from app.claims import _StoredClaim
    from app.files import _ImageRecord
    from app.match import _Candidate, _mirror_pair
    from app.notify import _Notice

    assert _CONN is not None
    _clear_memory()
    max_seq = 0

    for row in _CONN.execute("SELECT * FROM users"):
        user = User(
            id=row["id"],
            student_no=row["student_no"],
            nickname=row["nickname"],
            role=row["role"],
        )
        record = {"user": user, "password_hash": row["password_hash"]}
        auth._users_by_no[user.student_no] = record
        auth._users_by_id[user.id] = record

    for row in _CONN.execute("SELECT id, user_id FROM sessions"):
        if row["user_id"] in auth._users_by_id:
            auth._sessions[row["id"]] = row["user_id"]

    for row in _CONN.execute("SELECT * FROM files"):
        metadata = StoredFile(id=row["id"], mime=row["mime"], created_at=row["created_at"])
        files.FILES[row["id"]] = _ImageRecord(
            metadata=metadata, owner_id=row["owner_id"], data=row["data"]
        )

    for row in _CONN.execute("SELECT * FROM items"):
        item = Item.model_validate(
            {
                "id": row["id"],
                "owner_id": row["owner_id"],
                "type": row["type"],
                "status": row["status"],
                "version": row["version"],
                "category": row["category"],
                "color": row["color"],
                "brand": row["brand"],
                "description": row["description"],
                "occurred_on": row["occurred_on"],
                "day_part": row["day_part"],
                "visited_places": json.loads(row["visited_places"])
                if row["visited_places"]
                else None,
                "places_ordered": _bool(row["places_ordered"]),
                "found_place": row["found_place"],
                "place_note": row["place_note"],
                "subscribe_matches": _bool(row["subscribe_matches"]),
                "image_id": row["image_id"],
                "tags": json.loads(row["tags"]),
                "job_id": row["job_id"],
                "expires_on": row["expires_on"],
                "created_at": row["created_at"],
                "updated_at": row["updated_at"],
            }
        )
        items_mod.ITEMS[item.id] = item
        items_mod._SEQ[item.id] = row["seq"]
        max_seq = max(max_seq, int(row["seq"]))
    items_mod._SEQ_COUNTER = count(max_seq + 1)

    for row in _CONN.execute("SELECT * FROM matches"):
        lost = items_mod.ITEMS.get(row["lost_item_id"])
        found = items_mod.ITEMS.get(row["found_item_id"])
        if lost is None or found is None:
            continue
        score = Score.model_validate(json.loads(row["score_json"]))
        match.MATCHES[(lost.id, found.id)] = _Candidate(row["id"], score)
        _mirror_pair(lost, found, row["id"], score)

    for row in _CONN.execute("SELECT * FROM claims"):
        claim = Claim(
            id=row["id"],
            lost_item_id=row["lost_item_id"],
            found_item_id=row["found_item_id"],
            result=row["result"],
            created_at=row["created_at"],
        )
        claims.CLAIMS[claim.id] = _StoredClaim(row["user_id"], claim)

    for row in _CONN.execute("SELECT * FROM notifications"):
        notice = Notification(
            id=row["id"],
            type=row["type"],
            read=bool(row["read"]),
            lost_item_id=row["lost_item_id"],
            found_item_id=row["found_item_id"],
            title=row["title"],
            body=row["body"],
            created_at=row["created_at"],
        )
        notify._NOTIFICATIONS[notice.id] = _Notice(row["user_id"], notice)

    for row in _CONN.execute("SELECT * FROM reports"):
        report = Report(
            id=row["id"],
            item_id=row["item_id"],
            reason=row["reason"],
            created_at=row["created_at"],
            status=row["status"],
        )
        reports.REPORTS[report.id] = report
        if row["close_note"]:
            reports.CLOSE_NOTES[report.id] = row["close_note"]

    for row in _CONN.execute("SELECT * FROM jobs"):
        extract.JOBS[row["id"]] = Job(
            id=row["id"],
            item_id=row["item_id"],
            status=row["status"],
            error_code=row["error_code"],
            prompt_version=row["prompt_version"],
        )

    for row in _CONN.execute("SELECT scope_id, request_id, payload FROM idempotency"):
        idempotency._done[(row["scope_id"], row["request_id"])] = _load_model(row["payload"])


def _save_unlocked() -> None:
    from app import auth, claims, extract, files, idempotency, match, notify, reports
    from app import items as items_mod

    assert _CONN is not None
    conn = _CONN
    try:
        conn.execute("BEGIN IMMEDIATE")
        for table in (
            "users",
            "sessions",
            "items",
            "files",
            "matches",
            "claims",
            "notifications",
            "reports",
            "jobs",
            "idempotency",
        ):
            conn.execute(f"DELETE FROM {table}")

        conn.executemany(
            "INSERT INTO users (id, student_no, nickname, role, password_hash) "
            "VALUES (?, ?, ?, ?, ?)",
            [
                (
                    record["user"].id,
                    record["user"].student_no,
                    record["user"].nickname,
                    record["user"].role,
                    record["password_hash"],
                )
                for record in auth._users_by_id.values()
            ],
        )
        conn.executemany(
            "INSERT INTO sessions (id, user_id) VALUES (?, ?)",
            list(auth._sessions.items()),
        )
        conn.executemany(
            """
            INSERT INTO items (
                id, owner_id, type, status, version, category, color, brand, description,
                occurred_on, day_part, visited_places, places_ordered, found_place, place_note,
                subscribe_matches, image_id, tags, job_id, expires_on, created_at, updated_at, seq
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            [
                (
                    item.id,
                    item.owner_id,
                    item.type,
                    item.status,
                    item.version,
                    item.category,
                    item.color,
                    item.brand,
                    item.description,
                    item.occurred_on,
                    item.day_part,
                    json.dumps(item.visited_places, ensure_ascii=False)
                    if item.visited_places is not None
                    else None,
                    _flag(item.places_ordered),
                    item.found_place,
                    item.place_note,
                    _flag(item.subscribe_matches),
                    item.image_id,
                    json.dumps(
                        [tag.model_dump(mode="json") for tag in item.tags],
                        ensure_ascii=False,
                    ),
                    item.job_id,
                    item.expires_on,
                    item.created_at,
                    item.updated_at,
                    items_mod._SEQ.get(item.id, 0),
                )
                for item in items_mod.ITEMS.values()
            ],
        )
        conn.executemany(
            "INSERT INTO files (id, owner_id, mime, created_at, data) VALUES (?, ?, ?, ?, ?)",
            [
                (
                    record.metadata.id,
                    record.owner_id,
                    record.metadata.mime,
                    record.metadata.created_at,
                    record.data,
                )
                for record in files.FILES.values()
            ],
        )
        conn.executemany(
            "INSERT INTO matches (lost_item_id, found_item_id, id, score_json) VALUES (?, ?, ?, ?)",
            [
                (lost_id, found_id, candidate.id, candidate.score.model_dump_json())
                for (lost_id, found_id), candidate in match.MATCHES.items()
            ],
        )
        conn.executemany(
            """
            INSERT INTO claims (id, user_id, lost_item_id, found_item_id, result, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            [
                (
                    row.claim.id,
                    row.user_id,
                    row.claim.lost_item_id,
                    row.claim.found_item_id,
                    row.claim.result,
                    row.claim.created_at,
                )
                for row in claims.CLAIMS.values()
            ],
        )
        conn.executemany(
            """
            INSERT INTO notifications (
                id, user_id, type, read, lost_item_id, found_item_id, title, body, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            [
                (
                    row.notification.id,
                    row.user_id,
                    row.notification.type,
                    1 if row.notification.read else 0,
                    row.notification.lost_item_id,
                    row.notification.found_item_id,
                    row.notification.title,
                    row.notification.body,
                    row.notification.created_at,
                )
                for row in notify._NOTIFICATIONS.values()
            ],
        )
        conn.executemany(
            """
            INSERT INTO reports (id, item_id, reason, created_at, status, close_note)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            [
                (
                    report.id,
                    report.item_id,
                    report.reason,
                    report.created_at,
                    report.status,
                    reports.CLOSE_NOTES.get(report.id),
                )
                for report in reports.REPORTS.values()
            ],
        )
        conn.executemany(
            "INSERT INTO jobs (id, item_id, status, error_code, prompt_version) "
            "VALUES (?, ?, ?, ?, ?)",
            [
                (job.id, job.item_id, job.status, job.error_code, job.prompt_version)
                for job in extract.JOBS.values()
            ],
        )
        conn.executemany(
            "INSERT INTO idempotency (scope_id, request_id, payload) VALUES (?, ?, ?)",
            [
                (
                    scope_id,
                    request_id,
                    _dump_model(value)
                    if isinstance(value, BaseModel)
                    else json.dumps({"kind": "json", "data": value}, ensure_ascii=False),
                )
                for (scope_id, request_id), value in idempotency._done.items()
            ],
        )
        conn.commit()
    except Exception:
        conn.rollback()
        raise
