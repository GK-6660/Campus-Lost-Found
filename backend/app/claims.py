"""失主标记已找回或没找到。G 实现。"""

from dataclasses import dataclass
from datetime import datetime, timezone
from threading import Lock
from uuid import uuid4

from app.errors import Forbidden, FoundAlreadyReturned, InvalidState, NotFound
from app.items import ITEMS, lock, mark_returned_pair
from app.match import MATCHES, suppress_found
from app.notify import found_returned
from app.schemas import Claim, ClaimResult, Item, User

CLAIMS: dict[str, "_StoredClaim"] = {}
_LOCK = Lock()


@dataclass
class _StoredClaim:
    user_id: str
    claim: Claim


def _now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _open_pair(user: User, lost_id: str, found_id: str) -> tuple[Item, Item]:
    if lost_id == found_id:
        raise InvalidState("失物和拾获不能是同一条")
    lost = ITEMS.get(lost_id)
    if lost is None:
        raise NotFound("没有这条失物")
    if lost.owner_id != user.id:
        raise Forbidden("只能标记自己的失物")
    if lost.type != "lost":
        raise InvalidState("这条不是失物")
    found = ITEMS.get(found_id)
    if found is None:
        raise NotFound("没有这条拾获")
    if found.type != "found":
        raise InvalidState("这条不是拾获")
    return lost, found


def _returned_exists(found_id: str) -> bool:
    for row in CLAIMS.values():
        if row.claim.found_item_id == found_id and row.claim.result == "returned":
            return True
    return False


def _previous_not_found(lost_id: str, found_id: str) -> Claim | None:
    for row in CLAIMS.values():
        claim = row.claim
        if (
            claim.lost_item_id == lost_id
            and claim.found_item_id == found_id
            and claim.result == "not_found"
        ):
            return claim.model_copy()
    return None


def _insert(user_id: str, lost_id: str, found_id: str, result: ClaimResult) -> Claim:
    claim = Claim(
        id=str(uuid4()),
        lost_item_id=lost_id,
        found_item_id=found_id,
        result=result,
        created_at=_now(),
    )
    CLAIMS[claim.id] = _StoredClaim(user_id, claim)
    return claim.model_copy()


def _people_to_notify(found_id: str, claimant_id: str, finder_id: str) -> list[str]:
    """候选被关掉的人：拾获主人，以及其他失物的主人。"""
    user_ids: list[str] = []
    if finder_id != claimant_id:
        user_ids.append(finder_id)
    for lost_id, matched_found_id in MATCHES:
        if matched_found_id != found_id:
            continue
        other = ITEMS.get(lost_id)
        if other is not None and other.owner_id != claimant_id:
            user_ids.append(other.owner_id)
    return user_ids


def submit_claim(user: User, lost_id: str, found_id: str, result: ClaimResult) -> Claim:
    """returned 在同一把锁里改两条物品。not_found 只记一条，不改状态。"""
    with _LOCK:
        lost, found = _open_pair(user, lost_id, found_id)
        if result == "not_found":
            previous = _previous_not_found(lost_id, found_id)
            if previous is not None:
                return previous
            if lost.status != "open" or found.status != "open":
                if found.status == "returned" or _returned_exists(found_id):
                    raise FoundAlreadyReturned()
                raise InvalidState("只有开放中的物品可以标记")
            return _insert(user.id, lost_id, found_id, "not_found")

        if found.status == "returned" or _returned_exists(found_id):
            raise FoundAlreadyReturned()
        if lost.status != "open" or found.status != "open":
            raise InvalidState("只有开放中的物品可以标记")

        locked_lost = lock(lost_id, lost.version)
        locked_found = lock(found_id, found.version)
        mark_returned_pair(locked_lost, locked_found)
        listeners = _people_to_notify(found_id, user.id, found.owner_id)
        suppress_found(found_id)
        found_returned(listeners, lost_id, found_id)
        return _insert(user.id, lost_id, found_id, "returned")


def drop_for_item(item_id: str) -> None:
    with _LOCK:
        for claim_id, row in list(CLAIMS.items()):
            if row.claim.lost_item_id == item_id or row.claim.found_item_id == item_id:
                del CLAIMS[claim_id]


def list_mine(user: User) -> list[Claim]:
    rows = [row.claim for row in CLAIMS.values() if row.user_id == user.id]
    rows.sort(key=lambda claim: claim.created_at, reverse=True)
    return [claim.model_copy() for claim in rows]
