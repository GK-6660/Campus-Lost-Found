/** 词表的中英文显示名。接口值始终用英文枚举，这里只负责展示。 */

import type {
  Category,
  Color,
  DayPart,
  FoundPlaceCode,
  ItemStatus,
  ItemType,
  PathCode,
  PlaceCode,
} from "./api/types";
import type { Language } from "./i18n";

export const categoryOrder: Category[] = [
  "earphones",
  "campus_card",
  "keys",
  "bottle",
  "book",
  "clothing",
  "electronics",
  "umbrella",
  "bag",
  "other",
  "unknown",
];

export const colorOrder: Color[] = [
  "black",
  "white",
  "gray",
  "red",
  "orange",
  "yellow",
  "green",
  "blue",
  "purple",
  "pink",
  "brown",
  "multi",
  "unknown",
];

export const placeOrder: PlaceCode[] = [
  "library",
  "teaching_a",
  "teaching_b",
  "canteen_1",
  "canteen_2",
  "dorm",
  "gym",
  "admin_building",
];

export const pathOrder: PathCode[] = [
  "path_library_canteen_1",
  "path_library_admin",
  "path_library_teaching_a",
  "path_canteen_1_canteen_2",
  "path_dorm_canteen_2",
  "path_teaching_a_teaching_b",
  "path_teaching_b_gym",
  "path_gym_canteen_2",
];

export const dayPartOrder: DayPart[] = ["morning", "afternoon", "evening"];

export const categoryLabels: Record<Language, Record<Category, string>> = {
  zh: {
    earphones: "耳机",
    campus_card: "校园卡",
    keys: "钥匙",
    bottle: "水杯",
    book: "书",
    clothing: "衣物",
    electronics: "电子产品",
    umbrella: "伞",
    bag: "包",
    other: "其他",
    unknown: "未知",
  },
  en: {
    earphones: "Earphones",
    campus_card: "Campus card",
    keys: "Keys",
    bottle: "Water bottle",
    book: "Book",
    clothing: "Clothing",
    electronics: "Electronics",
    umbrella: "Umbrella",
    bag: "Bag",
    other: "Other",
    unknown: "Unknown",
  },
};

export const colorLabels: Record<Language, Record<Color, string>> = {
  zh: {
    black: "黑色",
    white: "白色",
    gray: "灰色",
    red: "红色",
    orange: "橙色",
    yellow: "黄色",
    green: "绿色",
    blue: "蓝色",
    purple: "紫色",
    pink: "粉色",
    brown: "棕色",
    multi: "多色",
    unknown: "未知",
  },
  en: {
    black: "Black",
    white: "White",
    gray: "Gray",
    red: "Red",
    orange: "Orange",
    yellow: "Yellow",
    green: "Green",
    blue: "Blue",
    purple: "Purple",
    pink: "Pink",
    brown: "Brown",
    multi: "Multicolor",
    unknown: "Unknown",
  },
};

export const placeLabels: Record<Language, Record<PlaceCode, string>> = {
  zh: {
    library: "图书馆",
    teaching_a: "教学楼 A",
    teaching_b: "教学楼 B",
    canteen_1: "一食堂",
    canteen_2: "二食堂",
    dorm: "宿舍区",
    gym: "体育馆",
    admin_building: "行政楼",
  },
  en: {
    library: "Library",
    teaching_a: "Teaching Building A",
    teaching_b: "Teaching Building B",
    canteen_1: "Canteen 1",
    canteen_2: "Canteen 2",
    dorm: "Dormitories",
    gym: "Gym",
    admin_building: "Administration Building",
  },
};

export const pathLabels: Record<Language, Record<PathCode, string>> = {
  zh: {
    path_library_canteen_1: "图书馆与一食堂之间的路上",
    path_library_admin: "图书馆与行政楼之间的路上",
    path_library_teaching_a: "图书馆与教学楼 A 之间的路上",
    path_canteen_1_canteen_2: "一食堂与二食堂之间的路上",
    path_dorm_canteen_2: "宿舍区与二食堂之间的路上",
    path_teaching_a_teaching_b: "教学楼 A 与教学楼 B 之间的路上",
    path_teaching_b_gym: "教学楼 B 与体育馆之间的路上",
    path_gym_canteen_2: "体育馆与二食堂之间的路上",
  },
  en: {
    path_library_canteen_1: "Between Library and Canteen 1",
    path_library_admin: "Between Library and Administration",
    path_library_teaching_a: "Between Library and Teaching A",
    path_canteen_1_canteen_2: "Between Canteen 1 and Canteen 2",
    path_dorm_canteen_2: "Between Dorms and Canteen 2",
    path_teaching_a_teaching_b: "Between Teaching A and Teaching B",
    path_teaching_b_gym: "Between Teaching B and Gym",
    path_gym_canteen_2: "Between Gym and Canteen 2",
  },
};

/** 拾获地点可能是楼栋，也可能是路径。 */
export function foundPlaceLabel(value: FoundPlaceCode, language: Language): string {
  return value.startsWith("path_")
    ? pathLabels[language][value as PathCode]
    : placeLabels[language][value as PlaceCode];
}

export const dayPartLabels: Record<Language, Record<DayPart, string>> = {
  zh: { morning: "上午", afternoon: "下午", evening: "晚上" },
  en: { morning: "Morning", afternoon: "Afternoon", evening: "Evening" },
};

export const typeLabels: Record<Language, Record<ItemType, string>> = {
  zh: { lost: "失物", found: "拾获" },
  en: { lost: "Lost", found: "Found" },
};

export const statusLabels: Record<Language, Record<ItemStatus, string>> = {
  zh: { draft: "草稿", open: "进行中", returned: "已找回", closed: "已关闭" },
  en: { draft: "Draft", open: "Open", returned: "Returned", closed: "Closed" },
};

export const reportStatusLabels: Record<Language, Record<"open" | "closed", string>> = {
  zh: { open: "待处理", closed: "已关闭" },
  en: { open: "Open", closed: "Closed" },
};

/** 候选理由在英文界面下的通用说明；中文保留服务端生成的完整理由。 */
export const reasonLabels: Record<Language, Record<string, string>> = {
  zh: {
    category: "类别",
    color: "颜色",
    place: "地点",
    time: "时间",
    brand: "品牌",
    keyword: "描述关键词",
  },
  en: {
    category: "Category",
    color: "Color",
    place: "Place",
    time: "Time",
    brand: "Brand",
    keyword: "Description keyword",
  },
};

/** 首页卡片上的一行地点。失物显示路线，拾获显示一栋楼。 */
export function itemPlaceText(
  item: {
    type: ItemType;
    visited_places: PlaceCode[] | null;
    found_place: FoundPlaceCode | null;
    place_note: string | null;
  },
  language: Language,
): string | null {
  if (item.type === "found") {
    if (!item.found_place) return null;
    const place = foundPlaceLabel(item.found_place, language);
    return item.place_note ? `${place} · ${item.place_note}` : place;
  }
  if (!item.visited_places?.length) return null;
  const places = item.visited_places.map((code) => placeLabels[language][code]);
  if (places.length <= 2) return places.join(" → ");
  return language === "zh"
    ? `${places[0]} 等 ${places.length} 处`
    : `${places[0]} and ${places.length - 1} more`;
}
