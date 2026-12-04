"""纯打分。F 实现。不读数据库，不写数据库。公式见 docs/软件设计说明书.md 第 5.7 节。"""

import json
import re
from datetime import date
from math import hypot
from pathlib import Path

from app.schemas import Item, Reason, Score, ScorePart

# 楼栋中心点坐标放在仓库根目录的 deploy/locations.json，只供地点打分使用。
LOCATIONS_FILE = Path(__file__).resolve().parents[2] / "deploy" / "locations.json"
PLACE_SCORE_MAX = 15
PLACE_DISTANCE_LIMIT_METERS = 800.0

CATEGORY_NAMES = {
    "earphones": "耳机",
    "campus_card": "校园卡",
    "keys": "钥匙",
    "bottle": "水杯",
    "book": "书",
    "clothing": "衣物",
    "electronics": "电子产品",
    "umbrella": "伞",
    "bag": "包",
    "other": "其他",
}

COLOR_NAMES = {
    "black": "黑色",
    "white": "白色",
    "gray": "灰色",
    "red": "红色",
    "orange": "橙色",
    "yellow": "黄色",
    "green": "绿色",
    "blue": "蓝色",
    "purple": "紫色",
    "pink": "粉色",
    "brown": "棕色",
    "multi": "多色",
}

PLACE_NAMES = {
    "library": "图书馆",
    "teaching_a": "教学楼 A",
    "teaching_b": "教学楼 B",
    "canteen_1": "一食堂",
    "canteen_2": "二食堂",
    "dorm": "宿舍区",
    "gym": "体育馆",
    "admin_building": "行政楼",
    "path_library_canteen_1": "图书馆与一食堂之间的路上",
    "path_library_admin": "图书馆与行政楼之间的路上",
    "path_library_teaching_a": "图书馆与教学楼 A 之间的路上",
    "path_canteen_1_canteen_2": "一食堂与二食堂之间的路上",
    "path_dorm_canteen_2": "宿舍区与二食堂之间的路上",
    "path_teaching_a_teaching_b": "教学楼 A 与教学楼 B 之间的路上",
    "path_teaching_b_gym": "教学楼 B 与体育馆之间的路上",
    "path_gym_canteen_2": "体育馆与二食堂之间的路上",
}


def _load_locations() -> dict[str, tuple[float, float]]:
    """读取楼栋中心点。文件缺失或格式不对时按「坐标缺失」处理，不让打分失败。"""
    try:
        raw = json.loads(LOCATIONS_FILE.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    if not isinstance(raw, dict):
        return {}
    locations: dict[str, tuple[float, float]] = {}
    for code, point in raw.items():
        if not isinstance(code, str) or not isinstance(point, dict):
            continue
        x, y = point.get("x"), point.get("y")
        if (
            isinstance(x, int | float)
            and not isinstance(x, bool)
            and isinstance(y, int | float)
            and not isinstance(y, bool)
        ):
            locations[code] = (float(x), float(y))
    return locations


LOCATIONS: dict[str, tuple[float, float]] = _load_locations()


def _point_distance(
    point: tuple[float, float], other: tuple[float, float]
) -> float:
    return hypot(point[0] - other[0], point[1] - other[1])


def _segment_distance(
    point: tuple[float, float],
    start: tuple[float, float],
    end: tuple[float, float],
) -> float:
    """点到线段的最短距离。"""
    dx, dy = end[0] - start[0], end[1] - start[1]
    if dx == 0 and dy == 0:
        return _point_distance(point, start)
    projection = (
        (point[0] - start[0]) * dx + (point[1] - start[1]) * dy
    ) / (dx * dx + dy * dy)
    ratio = max(0.0, min(1.0, projection))
    closest = (start[0] + ratio * dx, start[1] + ratio * dy)
    return _point_distance(point, closest)


def _known(value: str | None) -> bool:
    return bool(value and value != "unknown")


def score_category(a: str | None, b: str | None) -> ScorePart:
    if not _known(a) or not _known(b):
        return ScorePart(points=0, text="类别信息不足")
    if a == b:
        name = CATEGORY_NAMES.get(a, a)
        return ScorePart(points=40, text=f"类别相同：{name}")
    left = CATEGORY_NAMES.get(a, a)
    right = CATEGORY_NAMES.get(b, b)
    return ScorePart(points=-30, text=f"类别冲突：{left}与{right}", conflict=True)


def score_color(a: str | None, b: str | None) -> ScorePart:
    if not _known(a) or not _known(b):
        return ScorePart(points=0, text="颜色信息不足")
    same_group = {a, b} <= {"black", "gray"}
    if a == b or same_group:
        if a == b:
            text = f"颜色相同：{COLOR_NAMES.get(a, a)}"
        else:
            text = "颜色接近：黑色与灰色"
        return ScorePart(points=20, text=text)
    return ScorePart(points=0, text="颜色不同")


def score_place(
    found_place: str | None,
    visited_places: list[str] | None,
    ordered: bool | None,
) -> ScorePart:
    """按楼栋中心点计算距离。有序且不少于两栋时，再考虑整段路线。"""
    if not found_place or not visited_places:
        return ScorePart(points=0, text="地点信息不足")

    name = PLACE_NAMES.get(found_place, found_place)
    if found_place in visited_places:
        return ScorePart(points=PLACE_SCORE_MAX, text=f"出现在你去过的{name}")

    found = LOCATIONS.get(found_place)
    stops = [LOCATIONS.get(code) for code in visited_places]
    if found is None or any(stop is None for stop in stops):
        # 5.7 的回退规则：缺坐标时只看楼栋是否在失主选过的列表里。
        return ScorePart(points=0, text="缺少楼栋坐标，无法计算距离")

    points_with_coords = [stop for stop in stops if stop is not None]
    best_distance = _point_distance(found, points_with_coords[0])
    best_index = 0
    best_kind = "stop"
    for index, stop in enumerate(points_with_coords[1:], start=1):
        distance = _point_distance(found, stop)
        if distance < best_distance:
            best_distance = distance
            best_index = index
            best_kind = "stop"

    if ordered and len(points_with_coords) >= 2:
        for index in range(len(points_with_coords) - 1):
            distance = _segment_distance(
                found, points_with_coords[index], points_with_coords[index + 1]
            )
            if distance < best_distance:
                best_distance = distance
                best_index = index
                best_kind = "route"

    meters = round(best_distance)
    if best_distance >= PLACE_DISTANCE_LIMIT_METERS:
        return ScorePart(points=0, text=f"地点相距约 {meters} 米，不计分")

    points = round(PLACE_SCORE_MAX * (1 - best_distance / PLACE_DISTANCE_LIMIT_METERS))
    if best_kind == "route":
        if points == PLACE_SCORE_MAX:
            return ScorePart(points=points, text="出现在你去过的路线上")
        return ScorePart(points=points, text=f"沿途距离约 {meters} 米")

    stop_name = PLACE_NAMES.get(
        visited_places[best_index], visited_places[best_index]
    )
    return ScorePart(points=points, text=f"距你去过的{stop_name}约 {meters} 米")


def score_time(lost_on: str | None, found_on: str | None) -> ScorePart:
    if not lost_on or not found_on:
        return ScorePart(points=0, text="日期信息不足")
    try:
        lost_date = date.fromisoformat(lost_on)
        found_date = date.fromisoformat(found_on)
    except ValueError:
        return ScorePart(points=0, text="日期格式无效")

    delta = abs((found_date - lost_date).days)
    points = 15 * max(0, 1 - delta / 7)
    suspicious = found_date < lost_date
    if suspicious:
        points *= 0.5

    rounded_points = round(points)
    text = f"日期相差 {delta} 天"
    if suspicious:
        text += "，时间顺序存疑"
    return ScorePart(points=rounded_points, text=text)


def score_brand(a: str | None, b: str | None) -> ScorePart:
    left = a.strip() if a else ""
    right = b.strip() if b else ""
    if not left or not right:
        return ScorePart(points=0, text="品牌信息不足")
    if left.casefold() == right.casefold():
        return ScorePart(points=5, text=f"品牌相同：{left}")
    return ScorePart(points=0, text="品牌不同")


def score_keywords(lost_desc: str | None, found_desc: str | None) -> ScorePart:
    lost_tokens = _description_tokens(lost_desc)
    found_tokens = _description_tokens(found_desc)
    if not lost_tokens or not found_tokens:
        return ScorePart(points=0, text="描述信息不足")

    common = lost_tokens & found_tokens
    if not common:
        return ScorePart(points=0, text="描述中没有共同关键词")

    ratio = len(common) / min(len(lost_tokens), len(found_tokens))
    points = max(1, round(5 * ratio))
    examples = "、".join(sorted(common)[:3])
    return ScorePart(points=points, text=f"共同关键词：{examples}")


def _description_tokens(description: str | None) -> set[str]:
    """提取英文单词、数字和中文二字片段，供确定性的关键词比较使用。"""
    if not description:
        return set()

    normalized = description.casefold()
    tokens = set(re.findall(r"[a-z0-9]+", normalized))
    for chunk in re.findall(r"[\u4e00-\u9fff]+", normalized):
        if len(chunk) == 1:
            tokens.add(chunk)
        else:
            tokens.update(chunk[index : index + 2] for index in range(len(chunk) - 1))
    return tokens


def score_pair(lost: Item, found: Item) -> Score:
    scored_parts = [
        ("category", score_category(lost.category, found.category)),
        ("color", score_color(lost.color, found.color)),
        (
            "place",
            score_place(found.found_place, lost.visited_places, lost.places_ordered),
        ),
        ("time", score_time(lost.occurred_on, found.occurred_on)),
        ("brand", score_brand(lost.brand, found.brand)),
        ("keyword", score_keywords(lost.description, found.description)),
    ]
    reasons = [
        Reason(code=code, points=part.points, text=part.text)
        for code, part in scored_parts
        if not part.conflict
    ]
    conflicts = [
        Reason(code=code, points=part.points, text=part.text)
        for code, part in scored_parts
        if part.conflict
    ]
    return Score(
        score=sum(part.points for _, part in scored_parts),
        reasons=reasons,
        conflicts=conflicts,
        hard_conflict=bool(conflicts),
    )
