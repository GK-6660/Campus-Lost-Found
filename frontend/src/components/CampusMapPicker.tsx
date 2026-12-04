/** 示意性伪 3D 校园图。只选择固定楼栋代码，不采集或提交经纬度。 */

import { Button, Segmented, Tag } from "antd";
import { useState } from "react";

import type { PathCode, PlaceCode } from "../api/types";
import { useIsMobile } from "../hooks";
import { useLanguage } from "../i18n";
import type { Language } from "../i18n";
import { foundPlaceLabel } from "../labels";

type MapCode = PlaceCode | PathCode;

type Tone = "warm" | "sand" | "green";

type Building = {
  code: PlaceCode;
  x: number;
  y: number;
  s: number;
  h: number;
  tone: Tone;
};

// 位置按 deploy/locations.json 的平面坐标等距投影，只用于界面布局；
// 接口仍然只接收 place_code，不接收这里任何坐标。
const BUILDINGS: Building[] = [
  { code: "dorm", x: 82, y: 242, s: 50, h: 48, tone: "green" },
  { code: "canteen_1", x: 270, y: 214, s: 44, h: 36, tone: "warm" },
  { code: "library", x: 380, y: 166, s: 50, h: 44, tone: "sand" },
  { code: "admin_building", x: 545, y: 150, s: 44, h: 36, tone: "warm" },
  { code: "teaching_a", x: 516, y: 226, s: 48, h: 44, tone: "sand" },
  { code: "teaching_b", x: 654, y: 294, s: 48, h: 44, tone: "sand" },
  { code: "canteen_2", x: 406, y: 286, s: 44, h: 36, tone: "warm" },
  { code: "gym", x: 490, y: 374, s: 46, h: 40, tone: "green" },
];

const mapLabels: Record<Language, Record<PlaceCode, string>> = {
  zh: {
    library: "图书馆",
    teaching_a: "教学楼A",
    teaching_b: "教学楼B",
    canteen_1: "一食堂",
    canteen_2: "二食堂",
    dorm: "宿舍区",
    gym: "体育馆",
    admin_building: "行政楼",
  },
  en: {
    library: "Library",
    teaching_a: "Teaching A",
    teaching_b: "Teaching B",
    canteen_1: "Canteen 1",
    canteen_2: "Canteen 2",
    dorm: "Dorms",
    gym: "Gym",
    admin_building: "Admin",
  },
};

const hints: Record<
  Language,
  {
    multiple: string;
    single: string;
    clear: string;
    map: string;
    places: string;
    paths: string;
    pathHint: string;
  }
> = {
  zh: {
    multiple: "点击楼栋，按经过顺序记录。",
    single: "点击拾获所在的楼栋。",
    clear: "清空",
    map: "校园地图",
    places: "楼栋",
    paths: "在路上",
    pathHint: "点击两栋楼之间的路径。",
  },
  en: {
    multiple: "Click buildings in the order you passed them.",
    single: "Click the building where you found it.",
    clear: "Clear",
    map: "Campus map",
    places: "Buildings",
    paths: "On a path",
    pathHint: "Click a path between two buildings.",
  },
};

// 生成图上的楼栋中心，单位是整张图的百分比。换图后用校准模式重新点一遍。
const IMAGE_MARKERS: { code: PlaceCode; x: number; y: number }[] = [
  { code: "library", x: 40, y: 27 },
  { code: "admin_building", x: 65.5, y: 26 },
  { code: "canteen_1", x: 19, y: 41 },
  { code: "teaching_a", x: 60, y: 46 },
  { code: "teaching_b", x: 81.5, y: 38.5 },
  { code: "dorm", x: 22, y: 68 },
  { code: "canteen_2", x: 45, y: 63 },
  { code: "gym", x: 62, y: 73 },
];

const pathMapLabels: Record<Language, Record<PathCode, string>> = {
  zh: {
    path_library_canteen_1: "图书馆—一食堂",
    path_library_admin: "图书馆—行政楼",
    path_library_teaching_a: "图书馆—教学楼A",
    path_canteen_1_canteen_2: "一食堂—二食堂",
    path_dorm_canteen_2: "宿舍区—二食堂",
    path_teaching_a_teaching_b: "教学楼A—教学楼B",
    path_teaching_b_gym: "教学楼B—体育馆",
    path_gym_canteen_2: "体育馆—二食堂",
  },
  en: {
    path_library_canteen_1: "Library–Canteen 1",
    path_library_admin: "Library–Admin",
    path_library_teaching_a: "Library–Teaching A",
    path_canteen_1_canteen_2: "Canteen 1–Canteen 2",
    path_dorm_canteen_2: "Dorms–Canteen 2",
    path_teaching_a_teaching_b: "Teaching A–Teaching B",
    path_teaching_b_gym: "Teaching B–Gym",
    path_gym_canteen_2: "Gym–Canteen 2",
  },
};

type PathSegment = { code: PathCode; from: PlaceCode; to: PlaceCode };

const PATH_SEGMENTS: PathSegment[] = [
  { code: "path_library_canteen_1", from: "library", to: "canteen_1" },
  { code: "path_library_admin", from: "library", to: "admin_building" },
  { code: "path_library_teaching_a", from: "library", to: "teaching_a" },
  { code: "path_canteen_1_canteen_2", from: "canteen_1", to: "canteen_2" },
  { code: "path_dorm_canteen_2", from: "dorm", to: "canteen_2" },
  { code: "path_teaching_a_teaching_b", from: "teaching_a", to: "teaching_b" },
  { code: "path_teaching_b_gym", from: "teaching_b", to: "gym" },
  { code: "path_gym_canteen_2", from: "gym", to: "canteen_2" },
];

const markerByCode = new Map(IMAGE_MARKERS.map((marker) => [marker.code, marker]));

function pathMidpoint(path: PathSegment): { x: number; y: number } | null {
  const from = markerByCode.get(path.from);
  const to = markerByCode.get(path.to);
  if (!from || !to) return null;
  return { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
}

const MOBILE_ORDER: PlaceCode[] = [
  "admin_building",
  "library",
  "teaching_a",
  "teaching_b",
  "canteen_1",
  "canteen_2",
  "dorm",
  "gym",
];

const buildingByCode = new Map(BUILDINGS.map((building) => [building.code, building]));

function BuildingArt({ code, selected }: { code: PlaceCode; selected: boolean }) {
  const file = code === "canteen_1" ? "canteen_1c" : code;
  return (
    <img
      src={`/map-icons/${file}.png`}
      alt=""
      className={`clf-map-tile-art${selected ? " is-selected" : ""}`}
      aria-hidden="true"
      draggable={false}
    />
  );
}

type Props = {
  mode: "multiple" | "single";
  value?: MapCode[] | MapCode | null;
  onChange?: (value: MapCode[] | MapCode | null) => void;
  disabled?: boolean;
};

export default function CampusMapPicker({ mode, value, onChange, disabled = false }: Props) {
  const { language } = useLanguage();
  const selected: MapCode[] =
    mode === "multiple"
      ? Array.isArray(value)
        ? value
        : []
      : typeof value === "string"
        ? [value]
        : [];
  const copy = hints[language];
  const labels = mapLabels[language];
  const pathLabels = pathMapLabels[language];
  const isMobile = useIsMobile();
  const [imageFailed, setImageFailed] = useState(false);
  const [showPaths, setShowPaths] = useState(false);

  function toggle(code: MapCode) {
    if (disabled) return;
    if (mode === "single") {
      onChange?.(code);
      return;
    }
    onChange?.(
      selected.includes(code) ? selected.filter((item) => item !== code) : [...selected, code],
    );
  }

  function remove(code: MapCode) {
    if (disabled) return;
    if (mode === "single") {
      onChange?.(null);
      return;
    }
    onChange?.(selected.filter((item) => item !== code));
  }

  const route = selected
    .map((code) => BUILDINGS.find((building) => building.code === code))
    .filter((building): building is Building => building !== undefined);
  const routePoints = route.map((building) => `${building.x},${building.y - 6}`).join(" ");
  const imageRoutePoints = selected
    .map((code) => IMAGE_MARKERS.find((marker) => marker.code === code))
    .filter((marker): marker is { code: PlaceCode; x: number; y: number } => marker !== undefined)
    .map((marker) => `${marker.x},${marker.y}`)
    .join(" ");

  const hint = (
    <p className="clf-map-hint">
      {showPaths ? copy.pathHint : mode === "multiple" ? copy.multiple : copy.single}
    </p>
  );
  const chips =
    selected.length > 0 ? (
      <div className="clf-map-chips">
        {selected.map((code, index) => (
          <Tag key={code} closable={!disabled} onClose={() => remove(code)}>
            {mode === "multiple"
              ? `${index + 1} ${foundPlaceLabel(code, language)}`
              : foundPlaceLabel(code, language)}
          </Tag>
        ))}
        {!disabled && (
          <Button
            type="link"
            size="small"
            onClick={() => onChange?.(mode === "multiple" ? [] : null)}
          >
            {copy.clear}
          </Button>
        )}
      </div>
    ) : null;

  const pathSwitch =
    mode === "single" && (isMobile || !imageFailed) ? (
      <div className="clf-map-mode">
        <Segmented
          size="small"
          value={showPaths ? "paths" : "places"}
          onChange={(value) => setShowPaths(value === "paths")}
          options={[
            { label: copy.places, value: "places" },
            { label: copy.paths, value: "paths" },
          ]}
        />
      </div>
    ) : null;

  if (isMobile) {
    return (
      <div className="clf-map">
        {pathSwitch}
        <div className="clf-map-grid" role="group" aria-label={copy.map}>
          {showPaths
            ? PATH_SEGMENTS.map((path) => {
                const isSelected = selected.includes(path.code);
                return (
                  <button
                    key={path.code}
                    type="button"
                    className={`clf-map-tile clf-map-path-tile${
                      isSelected ? " is-selected" : ""
                    }`}
                    aria-pressed={isSelected}
                    aria-label={foundPlaceLabel(path.code, language)}
                    disabled={disabled}
                    onClick={() => toggle(path.code)}
                  >
                    <span className="clf-map-path-icon" aria-hidden="true" />
                    <span className="clf-map-tile-label">{pathLabels[path.code]}</span>
                  </button>
                );
              })
            : MOBILE_ORDER.map((code) => {
                const building = buildingByCode.get(code);
                if (!building) return null;
                const index = selected.indexOf(code);
                const isSelected = index >= 0;
                const label = labels[code];
                const accessibleLabel =
                  isSelected && mode === "multiple" ? `${index + 1}. ${label}` : label;
                return (
                  <button
                    key={code}
                    type="button"
                    className={`clf-map-tile${isSelected ? " is-selected" : ""}`}
                    aria-pressed={isSelected}
                    aria-label={accessibleLabel}
                    disabled={disabled}
                    onClick={() => toggle(code)}
                  >
                    <BuildingArt code={code} selected={isSelected} />
                    <span className="clf-map-tile-label">{label}</span>
                    {isSelected && mode === "multiple" && (
                      <span className="clf-map-tile-order">{index + 1}</span>
                    )}
                  </button>
                );
              })}
        </div>
        {hint}
        {chips}
      </div>
    );
  }

  const svgMap = (
    <div className="clf-map-scroll">
      <svg
        viewBox="0 0 760 420"
        className="clf-campus-map"
        role="group"
        aria-label={copy.map}
      >
          <rect x="16" y="16" width="728" height="388" rx="28" fill="#EAF1E7" />
          <g pointerEvents="none" aria-hidden="true">
            <path
              d="M70 240 C 170 225, 240 200, 330 205 S 470 255, 545 250 S 650 270, 710 292"
              stroke="#F7F0E4"
              strokeWidth="16"
              fill="none"
              strokeLinecap="round"
              opacity=".9"
            />
            <path
              d="M380 130 C 400 160, 420 190, 430 220 S 470 300, 500 335"
              stroke="#F7F0E4"
              strokeWidth="12"
              fill="none"
              strokeLinecap="round"
              opacity=".9"
            />
            <ellipse cx="628" cy="356" rx="56" ry="21" fill="#DCE8E6" stroke="#C9DCD8" strokeWidth="2" />
            <ellipse cx="628" cy="353" rx="36" ry="11" fill="#E9F1EF" opacity=".85" />
            {[
              [132, 116],
              [196, 330],
              [700, 182],
              [596, 86],
              [724, 338],
              [218, 92],
              [544, 350],
              [92, 336],
            ].map(([cx, cy], index) => (
              <g key={index}>
                <rect x={cx - 2} y={cy} width="4" height="10" rx="2" fill="#B9A58D" />
                <circle cx={cx} cy={cy - 5} r="10" fill="#A9C0A8" />
                <circle cx={cx - 6} cy={cy} r="7" fill="#B7CCB2" />
              </g>
            ))}
          </g>

          {routePoints && (
            <polyline
              points={routePoints}
              fill="none"
              stroke="#B9552C"
              strokeWidth="3"
              strokeDasharray="7 7"
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity=".55"
              pointerEvents="none"
            />
          )}

          {BUILDINGS.map((building) => {
            const index = selected.indexOf(building.code);
            const isSelected = index >= 0;
            const halfW = building.s * 0.866;
            const halfH = building.s * 0.5;
            const top = building.y - building.h;
            const label = labels[building.code];
            const accessibleLabel =
              isSelected && mode === "multiple" ? `${index + 1}. ${label}` : label;
            return (
              <g
                key={building.code}
                className={`clf-map-building clf-map-building--${building.tone}${
                  isSelected ? " is-selected" : ""
                }`}
                role="button"
                tabIndex={disabled ? -1 : 0}
                aria-label={accessibleLabel}
                aria-pressed={isSelected}
                aria-disabled={disabled}
                onClick={() => toggle(building.code)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    toggle(building.code);
                  }
                }}
              >
                <polygon
                  className="clf-map-side"
                  points={`${building.x - halfW},${top} ${building.x},${top + halfH} ${building.x},${top + halfH + building.h} ${building.x - halfW},${top + building.h}`}
                />
                <polygon
                  className="clf-map-side clf-map-side--right"
                  points={`${building.x},${top + halfH} ${building.x + halfW},${top} ${building.x + halfW},${top + building.h} ${building.x},${top + halfH + building.h}`}
                />
                <polygon
                  className="clf-map-top"
                  points={`${building.x},${top - halfH} ${building.x + halfW},${top} ${building.x},${top + halfH} ${building.x - halfW},${top}`}
                />
                <text
                  className="clf-map-label"
                  x={building.x}
                  y={top + 1}
                  textAnchor="middle"
                  dominantBaseline="middle"
                >
                  {label}
                </text>
                {isSelected && mode === "multiple" && (
                  <g className="clf-map-badge" pointerEvents="none">
                    <circle cx={building.x} cy={top + halfH + 12} r="10" />
                    <text
                      x={building.x}
                      y={top + halfH + 12}
                      textAnchor="middle"
                      dominantBaseline="middle"
                    >
                      {index + 1}
                    </text>
                  </g>
                )}
              </g>
            );
          })}
        </svg>
      </div>
  );

  const imageMap = (
    <div className="clf-map-image">
      <img
        src="/campus-map.webp"
        alt=""
        draggable={false}
        onError={() => setImageFailed(true)}
      />
      {!showPaths && mode === "multiple" && imageRoutePoints && (
        <svg
          className="clf-map-route"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <polyline
            points={imageRoutePoints}
            fill="none"
            stroke="#B9552C"
            strokeWidth="2.5"
            strokeDasharray="6 6"
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity=".6"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      )}
      {!showPaths &&
        IMAGE_MARKERS.map((marker) => {
          const index = selected.indexOf(marker.code);
          const isSelected = index >= 0;
          const label = labels[marker.code];
          const accessibleLabel =
            isSelected && mode === "multiple" ? `${index + 1}. ${label}` : label;
          return (
            <button
              key={marker.code}
              type="button"
              className={`clf-map-pin${isSelected ? " is-selected" : ""}`}
              style={{ left: `${marker.x}%`, top: `${marker.y}%` }}
              aria-pressed={isSelected}
              aria-label={accessibleLabel}
              disabled={disabled}
              onClick={() => toggle(marker.code)}
            >
              <span className="clf-map-pin-dot">
                {isSelected && mode === "multiple" ? index + 1 : ""}
              </span>
              <span className="clf-map-pin-label">{label}</span>
            </button>
          );
        })}
      {showPaths &&
        PATH_SEGMENTS.map((path) => {
          const midpoint = pathMidpoint(path);
          if (!midpoint) return null;
          const isSelected = selected.includes(path.code);
          return (
            <button
              key={path.code}
              type="button"
              className={`clf-map-path-pin${isSelected ? " is-selected" : ""}`}
              style={{ left: `${midpoint.x}%`, top: `${midpoint.y}%` }}
              aria-pressed={isSelected}
              aria-label={foundPlaceLabel(path.code, language)}
              disabled={disabled}
              onClick={() => toggle(path.code)}
            >
              <span className="clf-map-path-icon" aria-hidden="true" />
              <span>{pathLabels[path.code]}</span>
            </button>
          );
        })}
    </div>
  );

  return (
    <div className="clf-map">
      {pathSwitch}
      {imageFailed ? svgMap : imageMap}
      {hint}
      {chips}
    </div>
  );
}
