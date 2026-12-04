/** B2：拾获登记。在浏览器里涂黑照片，只上传涂黑图，然后轮询识别进度。 */

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ChangeEvent, DragEvent, PointerEvent as ReactPointerEvent } from "react";
import {
  Alert,
  Button,
  Card,
  Checkbox,
  DatePicker,
  Form,
  Input,
  Select,
  Space,
  Spin,
  Tag,
  Typography,
} from "antd";
import { ArrowLeftOutlined, PictureOutlined } from "@ant-design/icons";
import enUS from "antd/locale/en_US";
import zhCN from "antd/locale/zh_CN";
import dayjs from "dayjs";
import type { Dayjs } from "dayjs";

import { ApiError, newRequestId, request } from "../api/client";
import { uploadFile } from "../api/files";
import { confirmTags, createItem, publishItem, updateItem } from "../api/items";
import { pollJob } from "../api/jobs";
import type {
  Category,
  Color,
  DayPart,
  Item,
  ItemCreate,
  ItemPatch,
  JobStatus,
} from "../api/types";
import CampusMapPicker from "../components/CampusMapPicker";
import PageHeader from "../components/PageHeader";
import { redactImage } from "../features/redact";
import type { Stroke } from "../features/redact";
import { translate, useLanguage } from "../i18n";
import {
  categoryLabels,
  categoryOrder,
  colorLabels,
  colorOrder,
  dayPartLabels,
  dayPartOrder,
  statusLabels,
} from "../labels";

type FoundFormValues = Pick<
  ItemPatch,
  | "category"
  | "color"
  | "brand"
  | "description"
  | "occurred_on"
  | "day_part"
  | "found_place"
  | "place_note"
>;
type DraftFields = Required<FoundFormValues>;
type Intent = "save" | "publish";
type Busy = Intent | "confirm" | "redact" | "upload" | "refresh" | null;
type Notice = { type: "success" | "error" | "warning"; text: string };
type Rect = { x: number; y: number; width: number; height: number };
type SourceImage = { file: File; url: string; width: number; height: number };
type RedactedImage = { blob: Blob; url: string };
type PendingWrite =
  | { kind: "create"; intent: Intent; request_id: string; payload: ItemCreate }
  | {
      kind: "update";
      intent: Intent;
      id: string;
      version: number;
      request_id: string;
      patch: ItemPatch;
    }
  | { kind: "publish"; intent: Intent; id: string; version: number; request_id: string }
  | {
      kind: "confirm";
      intent: "confirm";
      id: string;
      version: number;
      request_id: string;
      category: Category;
      color: Color;
    };
type Props = {
  /** 由父页面提供当前用户的已有拾获；切换记录时使用对应 id 作为组件 key。 */
  initialItem?: Item;
  /** 登录入口由集成页面决定，不在 B2 中约定路由。 */
  onLoginRequired?: () => void;
  /** 返回我的物品。 */
  onBack?: () => void;
};

const fieldLabels: Record<keyof DraftFields, string> = {
  category: "类别",
  color: "颜色",
  brand: "品牌",
  description: "物品描述",
  occurred_on: "拾获日期",
  day_part: "拾获时段",
  found_place: "拾获地点",
  place_note: "补充位置",
};

const english: Record<string, string> = {
  拾获登记: "Report a found item",
  当前状态: "Current status",
  新建: "New",
  类别: "Category",
  颜色: "Color",
  品牌: "Brand",
  "品牌（可选）": "Brand (optional)",
  物品描述: "Item description",
  "物品描述（可选）": "Item description (optional)",
  拾获日期: "Date found",
  拾获时段: "Time of day found",
  拾获地点: "Found at",
  补充位置: "Location note",
  "补充位置（可选）": "Location note (optional)",
  返回我的物品: "Back to my items",
  "此页面用于拾获登记，请打开对应的失物页面。":
    "This page is for found items. Please open the lost-item page for this record.",
  "第一步：拍照并涂黑": "Step 1: Photo and redaction",
  "第二步：填写拾获信息": "Step 2: Found-item details",
  选择照片: "Choose a photo",
  "点击或拖拽照片到这里": "Click or drop a photo here",
  "支持 JPEG、PNG、WebP，最大 5MB": "JPEG, PNG or WebP, up to 5MB",
  撤销上一笔: "Undo last mark",
  清空涂黑: "Clear marks",
  待涂黑的拾获照片: "Found-item photo to redact",
  涂黑区域: "Redaction area",
  "拖动鼠标涂黑敏感信息。": "Drag to cover sensitive details.",
  照片不含需要遮挡的敏感信息: "This photo has nothing sensitive to hide",
  涂黑并上传: "Redact and upload",
  涂黑图预览: "Redacted preview",
  涂黑后的拾获照片: "Redacted found-item photo",
  下载涂黑图: "Download redacted image",
  重新上传: "Upload again",
  "涂黑图已上传。": "Redacted image uploaded.",
  可稍后手填: "You can fill this in later",
  请选择时段: "Select a time of day",
  选择所在楼栋: "Select the building",
  "例如：二楼靠窗": "e.g. by the window",
  例如物品的品牌名称: "Enter the item's brand",
  "颜色、型号、特征等": "Color, model, features and so on",
  "先涂黑姓名、学号、图案、码数和序列号，再上传。原图不会上传。":
    "Cover names, student numbers, patterns, sizes and serial numbers before uploading. The original is not uploaded.",
  保存草稿: "Save draft",
  发布: "Publish",
  确认类别和颜色: "Confirm category and color",
  重试上次提交: "Retry last submission",
  刷新并载入服务器内容: "Reload the latest record",
  "发布前需填日期、时段和地点。": "To publish: date, time of day and place.",
  "只支持 JPEG、PNG 或 WebP 图片。": "Only JPEG, PNG or WebP images are supported.",
  "图片不能超过 5MB。": "The image must be 5MB or smaller.",
  "请检查表单中标出的字段。": "Please check the highlighted fields.",
  "提交结果尚未确认，请点击“重试上次提交”。":
    'The submission result is uncertain. Click "Retry last submission".',
  "操作失败，请稍后再试。": "The action failed. Please try again later.",
  "物品已被更新，请载入最新记录并核对后再操作。":
    "This item changed. Reload the latest record and review it before continuing.",
  "提交字段不符合要求，请检查并修改。":
    "Some fields are invalid. Please check and correct them.",
  "请先登录，再继续操作。": "Please sign in before continuing.",
  "没有权限进行此操作。": "You do not have permission to perform this action.",
  "未找到该物品。": "The item was not found.",
  "该拾获物品已归还。": "This found item has already been returned.",
  "请求失败，请稍后再试。": "The request failed. Please try again later.",
  "没有待提交的操作。": "There is no pending submission.",
  "尚未保存草稿。": "The draft has not been saved yet.",
  "当前状态不能发布。": "This item cannot be published in its current state.",
  "草稿已保存，但还不能发布。": "Draft saved, but it is not ready to publish.",
  "请先选择类别和颜色。": "Select a category and color first.",
  "已确认，开始匹配。": "Confirmed. Matching has started.",
  "已载入最新记录。": "Latest record loaded.",
  "拾获信息已发布。": "Your found item has been published.",
  "草稿已保存。": "Draft saved.",
  "发布前请填写拾获日期、时段和拾获地点。":
    "Before publishing, fill in the date, time of day and place found.",
  "发布前请选择拾获日期": "Select the date found before publishing",
  "发布前请选择拾获时段": "Select the time of day found before publishing",
  "发布前请选择拾获地点": "Select where you found it before publishing",
  请选择日期: "Select date",
  "请选择有效日期，格式为 YYYY-MM-DD": "Select a valid date in YYYY-MM-DD format",
  请选择有效时段: "Select a valid time of day",
  "补充位置最多填写 80 个字符": "Location note must be 80 characters or fewer",
  "品牌最多填写 40 个字符": "Brand must be 40 characters or fewer",
  "物品描述最多填写 500 个字符": "Description must be 500 characters or fewer",
  "请先在照片上拖动鼠标，涂黑姓名、学号等敏感信息。":
    "Drag on the photo first to cover names, student numbers and other sensitive details.",
  "正在识别类别和颜色…": "Recognizing the category and color…",
  "识别完成，请核对后确认。": "Recognition finished. Check it, then confirm.",
  "识别超时，请手动填写后确认。": "Recognition timed out. Fill it in manually, then confirm.",
  "没有识别模型，请手动填写后确认。":
    "No recognition model is available. Fill it in manually, then confirm.",
};

for (const label of Object.values(fieldLabels)) {
  english[label + "不能为空"] = english[label] + " is required";
  english[label + "超过允许的长度或数量"] = english[label] + " exceeds the length or count limit";
  english[label + "的内容不合法"] = english[label] + " is invalid";
}

const rejectionCodes = [
  "unauthenticated",
  "forbidden",
  "not_found",
  "version_conflict",
  "invalid_state",
  "validation_error",
  "found_already_returned",
];

const imageTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
const maxImageBytes = 5 * 1024 * 1024;

function isFieldName(name: string): name is keyof DraftFields {
  return Object.hasOwn(fieldLabels, name);
}

function toFields(values: FoundFormValues): DraftFields {
  return {
    category:
      values.category == null
        ? null
        : categoryOrder.includes(values.category)
          ? values.category
          : "unknown",
    color:
      values.color == null
        ? null
        : colorOrder.includes(values.color)
          ? values.color
          : "unknown",
    brand: values.brand?.trim() || null,
    description: values.description?.trim() || null,
    occurred_on: values.occurred_on || null,
    day_part: values.day_part ?? null,
    found_place: values.found_place ?? null,
    place_note: values.place_note?.trim() || null,
  };
}

function formValuesFrom(fields: DraftFields): FoundFormValues {
  return {
    category: fields.category ?? undefined,
    color: fields.color ?? undefined,
    brand: fields.brand ?? undefined,
    description: fields.description ?? undefined,
    occurred_on: fields.occurred_on ?? undefined,
    day_part: fields.day_part ?? undefined,
    found_place: fields.found_place ?? undefined,
    place_note: fields.place_note ?? undefined,
  };
}

function changesFrom(fields: DraftFields, item: Item): ItemPatch {
  const previous = toFields(item);
  return Object.fromEntries(
    Object.entries(fields).filter(
      ([key, value]) =>
        JSON.stringify(value) !== JSON.stringify(previous[key as keyof DraftFields]),
    ),
  ) as ItemPatch;
}

function isValidDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00Z");
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function publishErrors(fields: DraftFields) {
  const errors: { name: keyof DraftFields; errors: string[] }[] = [];
  if (!fields.occurred_on) {
    errors.push({ name: "occurred_on", errors: ["发布前请选择拾获日期"] });
  } else if (!isValidDate(fields.occurred_on)) {
    errors.push({ name: "occurred_on", errors: ["请选择有效日期，格式为 YYYY-MM-DD"] });
  }
  if (!fields.day_part) {
    errors.push({ name: "day_part", errors: ["发布前请选择拾获时段"] });
  }
  if (!fields.found_place) {
    errors.push({ name: "found_place", errors: ["发布前请选择拾获地点"] });
  }
  return errors;
}

function isFormError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "errorFields" in error;
}

/** 类别和颜色都有且都已确认，才允许参与打分（5.5）。 */
function tagsConfirmed(item: Item): boolean {
  return (
    item.tags.some((tag) => tag.key === "category" && tag.confirmed) &&
    item.tags.some((tag) => tag.key === "color" && tag.confirmed)
  );
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

export default function FoundFormPage({ initialItem, onLoginRequired, onBack }: Props) {
  const [form] = Form.useForm<FoundFormValues>();
  const { language } = useLanguage();
  const t = (text: string) => translate(text, language, english);
  const [item, setItem] = useState<Item | null>(initialItem ?? null);
  const itemRef = useRef<Item | null>(initialItem ?? null);
  const [pending, setPending] = useState<PendingWrite | null>(null);
  const pendingRef = useRef<PendingWrite | null>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const busyRef = useRef(false);
  const [needsRefresh, setNeedsRefresh] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [source, setSource] = useState<SourceImage | null>(null);
  const [redacted, setRedacted] = useState<RedactedImage | null>(null);
  const [imageId, setImageId] = useState<string | null>(initialItem?.image_id ?? null);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [draftRect, setDraftRect] = useState<Rect | null>(null);
  const [display, setDisplay] = useState({ width: 0, height: 0 });
  const [dragging, setDragging] = useState(false);
  const [noSensitive, setNoSensitive] = useState(false);
  const [job, setJob] = useState<{
    status: JobStatus;
    errorCode: "timeout" | "no_model" | null;
  } | null>(null);

  const imageRef = useRef<HTMLImageElement | null>(null);
  const overlayRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dragStartRef = useRef<{ x: number; y: number } | null>(null);
  const sourceUrlRef = useRef<string | null>(null);
  const redactedUrlRef = useRef<string | null>(null);
  const mountedRef = useRef(true);

  const canEditDetails = item === null || (item.type === "found" && item.status === "draft");
  const wrongType = item !== null && item.type !== "found";
  const tagsEditable =
    item === null || (item.type === "found" && (item.status === "draft" || !tagsConfirmed(item)));
  const showConfirm = item !== null && item.status === "open" && !tagsConfirmed(item);
  const actionsDisabled = busy !== null || pending !== null || needsRefresh;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    const image = imageRef.current;
    if (!image || !source) return;
    const measure = () => setDisplay({ width: image.clientWidth, height: image.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(image);
    return () => observer.disconnect();
  }, [source]);

  useLayoutEffect(() => {
    const canvas = overlayRef.current;
    if (!canvas || !source || source.width <= 0 || display.width <= 0) return;
    canvas.width = Math.round(display.width);
    canvas.height = Math.round(display.height);
    const context = canvas.getContext("2d");
    if (!context) return;
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = "#000000";
    const scaleX = canvas.width / source.width;
    const scaleY = canvas.height / source.height;
    for (const stroke of strokes) {
      context.fillRect(
        stroke.x * scaleX,
        stroke.y * scaleY,
        stroke.width * scaleX,
        stroke.height * scaleY,
      );
    }
    if (draftRect) {
      context.fillRect(draftRect.x, draftRect.y, draftRect.width, draftRect.height);
    }
  }, [display, draftRect, source, strokes]);

  function revokeUrl(urlRef: { current: string | null }) {
    if (urlRef.current !== null) {
      URL.revokeObjectURL(urlRef.current);
      urlRef.current = null;
    }
  }

  function rememberPending(value: PendingWrite | null) {
    pendingRef.current = value;
    setPending(value);
  }

  function rememberItem(value: Item) {
    itemRef.current = value;
    setItem(value);
  }

  function handleError(error: unknown) {
    if (isFormError(error)) {
      setNotice({ type: "error", text: "请检查表单中标出的字段。" });
      return;
    }
    const rejected =
      error instanceof ApiError && error.status < 500 && rejectionCodes.includes(error.code);
    if (pendingRef.current !== null && !rejected) {
      setNotice({ type: "warning", text: "提交结果尚未确认，请点击“重试上次提交”。" });
      return;
    }
    if (!(error instanceof ApiError)) {
      setNotice({
        type: "error",
        text: error instanceof Error && error.message ? error.message : "操作失败，请稍后再试。",
      });
      return;
    }

    rememberPending(null);
    if (error.code === "version_conflict" || error.code === "invalid_state") {
      setNeedsRefresh(true);
      setNotice({
        type: "warning",
        text: "物品已被更新，请载入最新记录并核对后再操作。",
      });
      return;
    }
    if (error.code === "validation_error") {
      const fieldErrors = new Map<keyof DraftFields, string[]>();
      for (const field of error.fields ?? []) {
        const name = field.name.split(".")[0];
        if (!isFieldName(name)) continue;
        const label = fieldLabels[name];
        const text =
          field.code === "required"
            ? label + "不能为空"
            : field.code === "too_long"
              ? label + "超过允许的长度或数量"
              : label + "的内容不合法";
        fieldErrors.set(name, [...(fieldErrors.get(name) ?? []), text]);
      }
      form.setFields([...fieldErrors].map(([name, errors]) => ({ name, errors })));
      setNotice({ type: "error", text: "提交字段不符合要求，请检查并修改。" });
      return;
    }
    if (error.code === "unauthenticated") {
      setNotice({ type: "error", text: "请先登录，再继续操作。" });
      onLoginRequired?.();
      return;
    }
    const errorText: Record<string, string> = {
      forbidden: "没有权限进行此操作。",
      not_found: "未找到该物品。",
      found_already_returned: "该拾获物品已归还。",
    };
    setNotice({ type: "error", text: errorText[error.code] ?? "请求失败，请稍后再试。" });
  }

  function applyFile(file: File) {
    if (!canEditDetails) return;
    if (!imageTypes.has(file.type)) {
      setNotice({ type: "error", text: "只支持 JPEG、PNG 或 WebP 图片。" });
      return;
    }
    if (file.size > maxImageBytes) {
      setNotice({ type: "error", text: "图片不能超过 5MB。" });
      return;
    }
    // 换图时丢弃旧的原始图和旧的涂黑结果，避免误上传。
    revokeUrl(sourceUrlRef);
    revokeUrl(redactedUrlRef);
    const url = URL.createObjectURL(file);
    sourceUrlRef.current = url;
    setSource({ file, url, width: 0, height: 0 });
    setRedacted(null);
    setStrokes([]);
    setDraftRect(null);
    setNoSensitive(false);
    setJob(null);
    setNotice(null);
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null;
    event.target.value = "";
    if (file) applyFile(file);
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (file) applyFile(file);
  }

  function pointerPosition(event: ReactPointerEvent<HTMLCanvasElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    return {
      x: clamp(event.clientX - rect.left, 0, rect.width),
      y: clamp(event.clientY - rect.top, 0, rect.height),
      width: rect.width,
      height: rect.height,
    };
  }

  function handlePointerDown(event: ReactPointerEvent<HTMLCanvasElement>) {
    if (!source || busy !== null || !canEditDetails) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const point = pointerPosition(event);
    dragStartRef.current = { x: point.x, y: point.y };
    setDraftRect({ x: point.x, y: point.y, width: 0, height: 0 });
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLCanvasElement>) {
    const start = dragStartRef.current;
    if (!start) return;
    const point = pointerPosition(event);
    setDraftRect({
      x: Math.min(start.x, point.x),
      y: Math.min(start.y, point.y),
      width: Math.abs(point.x - start.x),
      height: Math.abs(point.y - start.y),
    });
  }

  function handlePointerUp(event: ReactPointerEvent<HTMLCanvasElement>) {
    const start = dragStartRef.current;
    dragStartRef.current = null;
    setDraftRect(null);
    if (!start || !source || source.width <= 0) return;
    const point = pointerPosition(event);
    const rect: Rect = {
      x: Math.min(start.x, point.x),
      y: Math.min(start.y, point.y),
      width: Math.abs(point.x - start.x),
      height: Math.abs(point.y - start.y),
    };
    // 屏幕坐标换算为原图像素后再保存（5.13）。
    if (rect.width < 4 || rect.height < 4 || point.width <= 0 || point.height <= 0) return;
    const scaleX = source.width / point.width;
    const scaleY = source.height / point.height;
    const x = clamp(Math.round(rect.x * scaleX), 0, source.width - 1);
    const y = clamp(Math.round(rect.y * scaleY), 0, source.height - 1);
    setStrokes((previous) => [
      ...previous,
      {
        x,
        y,
        width: Math.max(1, Math.min(source.width - x, Math.round(rect.width * scaleX))),
        height: Math.max(1, Math.min(source.height - y, Math.round(rect.height * scaleY))),
      },
    ]);
  }

  function handlePointerCancel() {
    dragStartRef.current = null;
    setDraftRect(null);
  }

  async function redactAndUpload() {
    if (!source || busyRef.current || !canEditDetails) return;
    if (strokes.length === 0 && !noSensitive) {
      setNotice({
        type: "warning",
        text: "请先在照片上拖动鼠标，涂黑姓名、学号等敏感信息。",
      });
      return;
    }
    busyRef.current = true;
    setBusy("redact");
    setNotice(null);
    try {
      // 按原图像素导出；导出后原图立即丢弃，只保留涂黑图。
      const blob = await redactImage(source.file, strokes);
      revokeUrl(sourceUrlRef);
      setSource(null);
      setStrokes([]);
      setDraftRect(null);
      setNoSensitive(false);
      revokeUrl(redactedUrlRef);
      const url = URL.createObjectURL(blob);
      redactedUrlRef.current = url;
      setRedacted({ blob, url });

      setBusy("upload");
      const id = await uploadFile(blob);
      if (!mountedRef.current) return;
      setImageId(id);
      setNotice({ type: "success", text: "涂黑图已上传。" });
    } catch (error) {
      handleError(error);
    } finally {
      busyRef.current = false;
      setBusy(null);
    }
  }

  async function retryUpload() {
    if (!redacted || busyRef.current) return;
    busyRef.current = true;
    setBusy("upload");
    setNotice(null);
    try {
      const id = await uploadFile(redacted.blob);
      if (!mountedRef.current) return;
      setImageId(id);
      setNotice({ type: "success", text: "涂黑图已上传。" });
    } catch (error) {
      handleError(error);
    } finally {
      busyRef.current = false;
      setBusy(null);
    }
  }

  function buildPayload(fields: DraftFields): ItemCreate {
    return {
      type: "found",
      request_id: newRequestId(),
      category: fields.category,
      color: fields.color,
      brand: fields.brand,
      description: fields.description,
      occurred_on: fields.occurred_on,
      day_part: fields.day_part,
      found_place: fields.found_place,
      place_note: fields.place_note,
      image_id: imageId,
      // 拾获没有路线和订阅字段（5.5）。
      visited_places: null,
      places_ordered: null,
      subscribe_matches: null,
    };
  }

  async function sendPending(): Promise<Item> {
    const operation = pendingRef.current;
    if (operation === null) throw new Error("没有待提交的操作。");
    let result: Item;
    if (operation.kind === "create") {
      result = await createItem(operation.payload);
    } else if (operation.kind === "update") {
      result = await updateItem(
        operation.id,
        operation.version,
        operation.patch,
        operation.request_id,
      );
    } else if (operation.kind === "publish") {
      result = await publishItem(operation.id, operation.version, operation.request_id);
    } else {
      result = await confirmTags(
        operation.id,
        operation.version,
        operation.category,
        operation.color,
        operation.request_id,
      );
    }
    rememberItem(result);
    rememberPending(null);
    return result;
  }

  async function runJob(record: Item) {
    if (record.job_id === null) return;
    setJob({ status: "processing", errorCode: null });
    try {
      const result = await pollJob(record.job_id);
      if (!mountedRef.current) return;
      setJob({ status: result.status, errorCode: result.error_code });
      if (result.status !== "succeeded") return;
      try {
        const latest = await request<Item>("/items/" + encodeURIComponent(record.id));
        if (!mountedRef.current) return;
        rememberItem(latest);
        form.setFieldsValue(formValuesFrom(toFields(latest)));
      } catch (error) {
        handleError(error);
      }
    } catch (error) {
      if (mountedRef.current) handleError(error);
    }
  }

  async function submit(intent: Intent, retry = false) {
    if (busyRef.current || needsRefresh) return;
    if (!retry && pendingRef.current !== null) return;
    if (retry && pendingRef.current === null) return;
    const current = itemRef.current;
    if (!retry && current !== null && (current.type !== "found" || current.status !== "draft"))
      return;

    busyRef.current = true;
    setBusy(intent);
    setNotice(null);
    try {
      let record = current;
      if (!retry) {
        const values = await form.validateFields();
        const fields = toFields(values);
        if (intent === "publish") {
          const errors = publishErrors(fields);
          if (errors.length) {
            form.setFields(errors);
            form.scrollToField(errors[0].name);
            setNotice({
              type: "error",
              text: "发布前请填写拾获日期、时段和拾获地点。",
            });
            return;
          }
        }
        if (record === null) {
          rememberPending({
            kind: "create",
            intent,
            request_id: newRequestId(),
            payload: buildPayload(fields),
          });
        } else {
          const patch = changesFrom(fields, record);
          if ((imageId ?? null) !== (record.image_id ?? null)) {
            patch.image_id = imageId;
          }
          if (Object.keys(patch).length) {
            rememberPending({
              kind: "update",
              intent,
              id: record.id,
              version: record.version,
              request_id: newRequestId(),
              patch,
            });
          }
        }
      }
      if (pendingRef.current !== null) record = await sendPending();
      if (record === null) throw new Error("尚未保存草稿。");

      if (intent === "publish" && record.status !== "open") {
        if (record.status !== "draft") throw new Error("当前状态不能发布。");
        const errors = publishErrors(toFields(record));
        if (errors.length) {
          form.setFields(errors);
          setNotice({ type: "error", text: "草稿已保存，但还不能发布。" });
          return;
        }
        rememberPending({
          kind: "publish",
          intent,
          id: record.id,
          version: record.version,
          request_id: newRequestId(),
        });
        record = await sendPending();
      }
      setNotice({
        type: "success",
        text: intent === "publish" ? "拾获信息已发布。" : "草稿已保存。",
      });
      if (intent === "publish" && record.job_id !== null) {
        void runJob(record);
      }
    } catch (error) {
      handleError(error);
    } finally {
      busyRef.current = false;
      setBusy(null);
    }
  }

  async function submitConfirm(retry = false) {
    if (busyRef.current || needsRefresh) return;
    const record = itemRef.current;
    if (record === null) return;
    if (!retry && pendingRef.current !== null) return;
    if (retry && pendingRef.current === null) return;

    busyRef.current = true;
    setBusy("confirm");
    setNotice(null);
    try {
      if (!retry) {
        const values = await form.validateFields(["category", "color"]);
        const category = values.category;
        const color = values.color;
        if (!category || !color) {
          setNotice({ type: "error", text: "请先选择类别和颜色。" });
          return;
        }
        rememberPending({
          kind: "confirm",
          intent: "confirm",
          id: record.id,
          version: record.version,
          request_id: newRequestId(),
          category,
          color,
        });
      }
      await sendPending();
      // 确认后清除识别失败的提示，避免与“已确认”状态矛盾。
      setJob(null);
      setNotice({ type: "success", text: "已确认，开始匹配。" });
    } catch (error) {
      handleError(error);
    } finally {
      busyRef.current = false;
      setBusy(null);
    }
  }

  async function refreshItem() {
    if (busyRef.current || pendingRef.current !== null || itemRef.current === null) return;
    busyRef.current = true;
    setBusy("refresh");
    try {
      const latest = await request<Item>("/items/" + encodeURIComponent(itemRef.current.id));
      rememberItem(latest);
      form.setFieldsValue(formValuesFrom(toFields(latest)));
      setImageId(latest.image_id ?? null);
      setNeedsRefresh(false);
      setNotice({ type: "success", text: "已载入最新记录。" });
    } catch (error) {
      handleError(error);
    } finally {
      busyRef.current = false;
      setBusy(null);
    }
  }

  const jobAlert =
    job === null
      ? null
      : job.status === "processing"
        ? { type: "info" as const, text: "正在识别类别和颜色…" }
        : job.status === "succeeded"
          ? { type: "success" as const, text: "识别完成，请核对后确认。" }
          : {
              type: "warning" as const,
              text:
                job.errorCode === "timeout"
                  ? "识别超时，请手动填写后确认。"
                  : "没有识别模型，请手动填写后确认。",
            };

  const statusTone =
    item === null
      ? "default"
      : item.status === "open"
        ? "processing"
        : item.status === "returned"
          ? "success"
          : "default";

  return (
    <section>
      <PageHeader
        title={t("拾获登记")}
                extra={
          <Space wrap>
            <Tag color={statusTone}>
              {item === null ? t("新建") : statusLabels[language][item.status]}
            </Tag>
            {onBack && (
              <Button icon={<ArrowLeftOutlined />} onClick={onBack}>
                {t("返回我的物品")}
              </Button>
            )}
          </Space>
        }
      />

      {wrongType && (
        <Alert
          type="error"
          showIcon
          message={t("此页面用于拾获登记，请打开对应的失物页面。")}
          style={{ marginBottom: 16 }}
        />
      )}
      {notice !== null && (
        <Alert
          type={notice.type}
          showIcon
          message={t(notice.text)}
          style={{ marginBottom: 16 }}
        />
      )}
      {needsRefresh && (
        <Alert
          type="warning"
          showIcon
          message={t("物品已被更新，请载入最新记录并核对后再操作。")}
          action={
            <Button
              size="small"
              onClick={() => void refreshItem()}
              loading={busy === "refresh"}
              disabled={busy !== null}
            >
              {t("刷新并载入服务器内容")}
            </Button>
          }
          style={{ marginBottom: 16 }}
        />
      )}

      <Form
        form={form}
        layout="vertical"
        initialValues={formValuesFrom(toFields(initialItem ?? {}))}
        onValuesChange={(changed: FoundFormValues) => {
          setNotice(null);
          // Only touch fields that actually show an error; calling setFields on
          // every keystroke makes rc-field-form's meta diff warn spuriously.
          const invalid = new Set(
            form.getFieldsError().flatMap((field) => (field.errors.length ? [field.name[0]] : [])),
          );
          const names = Object.keys(changed)
            .filter(isFieldName)
            .filter((name) => invalid.has(name));
          if (names.length) {
            form.setFields(names.map((name) => ({ name, errors: [] })));
          }
        }}
      >
        <div className="clf-form-layout">
          <div className="clf-form-main">
            <Card className="clf-section-card" title={t("第一步：拍照并涂黑")}>
              <Alert
                type="warning"
                showIcon
                message={t(
                  "先涂黑姓名、学号、图案、码数和序列号，再上传。原图不会上传。",
                )}
                style={{ marginBottom: 16 }}
              />
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                hidden
                onChange={handleFileChange}
              />

              {canEditDetails && source === null && redacted === null && (
                <div
                  className={`clf-upload-zone${dragging ? " clf-upload-zone--active" : ""}`}
                  role="button"
                  tabIndex={actionsDisabled ? -1 : 0}
                  aria-disabled={actionsDisabled}
                  onClick={() => {
                    if (!actionsDisabled) fileInputRef.current?.click();
                  }}
                  onKeyDown={(event) => {
                    if ((event.key === "Enter" || event.key === " ") && !actionsDisabled) {
                      event.preventDefault();
                      fileInputRef.current?.click();
                    }
                  }}
                  onDragOver={(event) => {
                    event.preventDefault();
                    if (!actionsDisabled) setDragging(true);
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={handleDrop}
                >
                  <PictureOutlined style={{ fontSize: 30, color: "var(--clf-primary)" }} />
                  <strong>{t("点击或拖拽照片到这里")}</strong>
                  <span>{t("支持 JPEG、PNG、WebP，最大 5MB")}</span>
                </div>
              )}

              {source !== null && (
                <>
                  <Space wrap>
                    <Button
                      htmlType="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={!canEditDetails || actionsDisabled}
                    >
                      {t("选择照片")}
                    </Button>
                    <Button
                      htmlType="button"
                      onClick={() => setStrokes((previous) => previous.slice(0, -1))}
                      disabled={strokes.length === 0 || actionsDisabled}
                    >
                      {t("撤销上一笔")}
                    </Button>
                    <Button
                      htmlType="button"
                      onClick={() => setStrokes([])}
                      disabled={strokes.length === 0 || actionsDisabled}
                    >
                      {t("清空涂黑")}
                    </Button>
                  </Space>

                  <div className="clf-redact-stage">
                    <img
                      ref={imageRef}
                      src={source.url}
                      alt={t("待涂黑的拾获照片")}
                      draggable={false}
                      onLoad={(event) => {
                        const image = event.currentTarget;
                        setSource((previous) =>
                          previous === null
                            ? previous
                            : {
                                ...previous,
                                width: image.naturalWidth,
                                height: image.naturalHeight,
                              },
                        );
                      }}
                    />
                    <canvas
                      ref={overlayRef}
                      aria-label={t("涂黑区域")}
                      onPointerDown={handlePointerDown}
                      onPointerMove={handlePointerMove}
                      onPointerUp={handlePointerUp}
                      onPointerCancel={handlePointerCancel}
                    />
                  </div>
                  <Typography.Text type="secondary" style={{ display: "block", marginTop: 8 }}>
                    {t("拖动鼠标涂黑敏感信息。")}
                  </Typography.Text>
                  <Checkbox
                    checked={noSensitive}
                    disabled={actionsDisabled}
                    onChange={(event) => setNoSensitive(event.target.checked)}
                    style={{ marginTop: 8 }}
                  >
                    {t("照片不含需要遮挡的敏感信息")}
                  </Checkbox>
                  <div style={{ marginTop: 12 }}>
                    <Button
                      type="primary"
                      htmlType="button"
                      onClick={() => void redactAndUpload()}
                      loading={busy === "redact" || busy === "upload"}
                      disabled={actionsDisabled || (strokes.length === 0 && !noSensitive)}
                    >
                      {t("涂黑并上传")}
                    </Button>
                  </div>
                </>
              )}

              {redacted !== null && (
                <div style={{ marginTop: 16 }}>
                  <Typography.Text type="secondary">
                    {t("涂黑图预览")}
                  </Typography.Text>
                  <img
                    src={redacted.url}
                    alt={t("涂黑后的拾获照片")}
                    style={{
                      display: "block",
                      maxWidth: "100%",
                      marginTop: 8,
                      borderRadius: 12,
                    }}
                  />
                  <Space style={{ marginTop: 8 }} wrap>
                    <a href={redacted.url} download="redacted-image">
                      {t("下载涂黑图")}
                    </a>
                    {imageId === null && (
                      <Button
                        htmlType="button"
                        onClick={() => void retryUpload()}
                        loading={busy === "upload"}
                        disabled={actionsDisabled}
                      >
                        {t("重新上传")}
                      </Button>
                    )}
                  </Space>
                </div>
              )}

              {imageId !== null && (
                <Typography.Paragraph type="success" style={{ marginTop: 8 }}>
                  {t("涂黑图已上传。")}
                </Typography.Paragraph>
              )}
            </Card>

            <Card className="clf-section-card" title={t("第二步：填写拾获信息")}>
              <div className="clf-field-grid">
                <Form.Item name="category" label={t("类别")}>
                  <Select<Category>
                    options={categoryOrder.map((value) => ({
                      value,
                      label: categoryLabels[language][value],
                    }))}
                    placeholder={t("可稍后手填")}
                    allowClear
                    disabled={!tagsEditable || wrongType}
                  />
                </Form.Item>
                <Form.Item name="color" label={t("颜色")}>
                  <Select<Color>
                    options={colorOrder.map((value) => ({
                      value,
                      label: colorLabels[language][value],
                    }))}
                    placeholder={t("可稍后手填")}
                    allowClear
                    disabled={!tagsEditable || wrongType}
                  />
                </Form.Item>
                <Form.Item
                  name="occurred_on"
                  label={t("拾获日期")}
                  getValueProps={(value: string | null) => ({
                    value: value ? dayjs(value) : null,
                  })}
                  normalize={(value: Dayjs | null) =>
                    value ? value.format("YYYY-MM-DD") : null
                  }
                  rules={[
                    {
                      validator: (_, value: string | null | undefined) =>
                        !value || isValidDate(value)
                          ? Promise.resolve()
                          : Promise.reject(new Error(t("请选择有效日期，格式为 YYYY-MM-DD"))),
                    },
                  ]}
                >
                  <DatePicker
                    format="YYYY-MM-DD"
                    locale={language === "zh" ? zhCN.DatePicker : enUS.DatePicker}
                    placeholder={t("请选择日期")}
                    style={{ width: "100%" }}
                    disabled={!canEditDetails || wrongType}
                  />
                </Form.Item>
                <Form.Item
                  name="day_part"
                  label={t("拾获时段")}
                  rules={[
                    {
                      type: "enum",
                      enum: dayPartOrder,
                      message: t("请选择有效时段"),
                    },
                  ]}
                >
                  <Select<DayPart>
                    options={dayPartOrder.map((value) => ({
                      value,
                      label: dayPartLabels[language][value],
                    }))}
                    placeholder={t("请选择时段")}
                    allowClear
                    disabled={!canEditDetails || wrongType}
                  />
                </Form.Item>
                <Form.Item
                  className="clf-field-wide"
                  name="found_place"
                  label={t("拾获地点")}
                >
                  <CampusMapPicker
                    mode="single"
                    disabled={!canEditDetails || wrongType}
                  />
                </Form.Item>
                <Form.Item
                  className="clf-field-wide"
                  name="place_note"
                  label={t("补充位置（可选）")}
                  rules={[{ max: 80, message: t("补充位置最多填写 80 个字符") }]}
                >
                  <Input
                    placeholder={t("例如：二楼靠窗")}
                    maxLength={80}
                    showCount
                    disabled={!canEditDetails || wrongType}
                  />
                </Form.Item>
                <Form.Item
                  className="clf-field-wide"
                  name="brand"
                  label={t("品牌（可选）")}
                  rules={[{ max: 40, message: t("品牌最多填写 40 个字符") }]}
                >
                  <Input
                    placeholder={t("例如物品的品牌名称")}
                    maxLength={40}
                    showCount
                    disabled={!canEditDetails || wrongType}
                  />
                </Form.Item>
                <Form.Item
                  className="clf-field-wide"
                  name="description"
                  label={t("物品描述（可选）")}
                  rules={[{ max: 500, message: t("物品描述最多填写 500 个字符") }]}
                >
                  <Input.TextArea
                    placeholder={t("颜色、型号、特征等")}
                    rows={3}
                    maxLength={500}
                    showCount
                    disabled={!canEditDetails || wrongType}
                  />
                </Form.Item>
              </div>
            </Card>
          </div>

          <aside className="clf-form-aside">
            <Card className="clf-section-card" title={t("发布")}>
              {jobAlert !== null && (
                <Alert
                  type={jobAlert.type}
                  showIcon
                  icon={job?.status === "processing" ? <Spin size="small" /> : undefined}
                  message={t(jobAlert.text)}
                  style={{ marginBottom: 12 }}
                />
              )}
              <p className="clf-hint" style={{ marginBottom: 14 }}>
                {t("发布前需填日期、时段和地点。")}
              </p>
              <Space direction="vertical" size={10} style={{ width: "100%" }}>
                {canEditDetails && (
                  <>
                    <Button
                      type="primary"
                      block
                      htmlType="button"
                      onClick={() => void submit("publish")}
                      loading={busy === "publish"}
                      disabled={actionsDisabled || wrongType}
                    >
                      {t("发布")}
                    </Button>
                    <Button
                      block
                      htmlType="button"
                      onClick={() => void submit("save")}
                      loading={busy === "save"}
                      disabled={actionsDisabled || wrongType}
                    >
                      {t("保存草稿")}
                    </Button>
                  </>
                )}
                {showConfirm && (
                  <Button
                    type="primary"
                    block
                    htmlType="button"
                    onClick={() => void submitConfirm()}
                    loading={busy === "confirm"}
                    disabled={actionsDisabled || job?.status === "processing"}
                  >
                    {t("确认类别和颜色")}
                  </Button>
                )}
                {pending !== null && (
                  <Button
                    block
                    htmlType="button"
                    onClick={() =>
                      void (pending.kind === "confirm"
                        ? submitConfirm(true)
                        : submit(pending.intent, true))
                    }
                    disabled={busy !== null}
                  >
                    {t("重试上次提交")}
                  </Button>
                )}
              </Space>
            </Card>
          </aside>
        </div>
      </Form>
    </section>
  );
}
