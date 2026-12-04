"""维护账号和失物记录。改库前先停掉后端，改完再启动，避免内存快照把修改盖掉。

用法（在 /opt/clf/backend 下）：

    .venv/bin/python -m app.maintain users
    .venv/bin/python -m app.maintain items
    .venv/bin/python -m app.maintain reset-password 学号 新密码
"""

from __future__ import annotations

import sqlite3
import sys

from app.auth import _hasher
from app.db import DATABASE_PATH


def _connect() -> sqlite3.Connection:
    if not DATABASE_PATH.exists():
        raise SystemExit(f"数据库还不存在：{DATABASE_PATH}")
    conn = sqlite3.connect(DATABASE_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def _users() -> None:
    with _connect() as conn:
        rows = conn.execute(
            "SELECT student_no, nickname, role FROM users ORDER BY student_no"
        ).fetchall()
    if not rows:
        print("没有账号")
        return
    for row in rows:
        print(f"{row['student_no']}\t{row['nickname']}\t{row['role']}")


def _items() -> None:
    with _connect() as conn:
        rows = conn.execute(
            """
            SELECT items.type, items.status, users.student_no, items.category, items.color,
                   items.occurred_on, items.description, items.updated_at
            FROM items
            LEFT JOIN users ON users.id = items.owner_id
            ORDER BY items.updated_at DESC
            """
        ).fetchall()
    if not rows:
        print("没有失物或拾获")
        return
    for row in rows:
        description = (row["description"] or "").replace("\n", " ")
        if len(description) > 40:
            description = description[:40] + "…"
        print(
            f"{row['type']}\t{row['status']}\t{row['student_no'] or '-'}\t"
            f"{row['category'] or '-'}\t{row['color'] or '-'}\t{row['occurred_on'] or '-'}\t"
            f"{description}\t{row['updated_at']}"
        )


def _service_is_running() -> bool:
    import subprocess

    result = subprocess.run(
        ["systemctl", "is-active", "clf-backend"],
        capture_output=True,
        text=True,
        check=False,
    )
    return result.stdout.strip() == "active"


def _reset_password(student_no: str, password: str) -> None:
    if len(password) < 8 or len(password) > 64:
        raise SystemExit("密码长度要在 8 到 64 位之间")
    if _service_is_running():
        raise SystemExit(
            "clf-backend 正在运行。先 sudo systemctl stop clf-backend，"
            "改完再 sudo systemctl start clf-backend。"
        )
    digest = _hasher.hash(password)
    with _connect() as conn:
        cur = conn.execute(
            "UPDATE users SET password_hash = ? WHERE student_no = ?",
            (digest, student_no),
        )
        if cur.rowcount != 1:
            raise SystemExit(f"没有这个学号：{student_no}")
        conn.commit()
    print(f"已更新 {student_no} 的密码。现在可以 sudo systemctl start clf-backend。")


def main(argv: list[str]) -> None:
    if len(argv) == 2 and argv[1] == "users":
        _users()
        return
    if len(argv) == 2 and argv[1] == "items":
        _items()
        return
    if len(argv) == 4 and argv[1] == "reset-password":
        _reset_password(argv[2], argv[3])
        return
    raise SystemExit(
        "用法：python -m app.maintain users | items | reset-password 学号 新密码"
    )


if __name__ == "__main__":
    main(sys.argv)
