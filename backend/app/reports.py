"""举报和下架。G 实现。"""

from datetime import datetime, timezone
from uuid import uuid4

from app.auth import require_admin
from app.errors import FieldError, NotFound, ValidationError
from app.items import ITEMS, lock, mark_closed
from app.notify import taken_down
from app.schemas import Item, Report, User

REPORTS: dict[str, Report] = {}
# 下架说明。原举报理由留在 Report.reason，避免被覆盖后查不到。
CLOSE_NOTES: dict[str, str] = {}


def _now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _check_reason(reason: str) -> str:
    text = reason.strip()
    if not text:
        raise ValidationError([FieldError("reason", "required")], "请填写理由")
    if len(text) > 200:
        raise ValidationError([FieldError("reason", "too_long")], "理由过长")
    return text


def create(user: User, item_id: str, reason: str) -> Report:
    """不能举报自己的物品。新建记录为 open。"""
    text = _check_reason(reason)
    item = ITEMS.get(item_id)
    if item is None:
        raise NotFound("没有这条物品")
    if item.owner_id == user.id:
        raise ValidationError([FieldError("item_id", "unknown_enum")], "不能举报自己的物品")
    report = Report(id=str(uuid4()), item_id=item_id, reason=text, created_at=_now(), status="open")
    REPORTS[report.id] = report
    return report.model_copy()


def drop_for_item(item_id: str) -> None:
    for report_id, report in list(REPORTS.items()):
        if report.item_id == item_id:
            CLOSE_NOTES.pop(report_id, None)
            del REPORTS[report_id]


def list_open(admin: User) -> list[Report]:
    require_admin(admin)
    rows = [report for report in REPORTS.values() if report.status == "open"]
    rows.sort(key=lambda report: report.created_at, reverse=True)
    return [report.model_copy() for report in rows]


def _close_open_reports(item_id: str, reason: str) -> None:
    """把该物品上仍开放的举报改为 closed，并记下下架说明。"""
    for report in REPORTS.values():
        if report.item_id == item_id and report.status == "open":
            report.status = "closed"
            CLOSE_NOTES[report.id] = reason


def takedown(admin: User, item_id: str, version: int, reason: str) -> Item:
    require_admin(admin)
    text = _check_reason(reason)
    item = lock(item_id, version)
    mark_closed(item)
    _close_open_reports(item_id, text)
    taken_down(item.owner_id, item.id)
    return item.model_copy(deep=True)
