import { useEffect, useRef, useState } from "react";
import { Alert, Button, Card, Checkbox, DatePicker, Form, Input, Select, Space, Tag } from "antd";
import { ArrowLeftOutlined } from "@ant-design/icons";
import enUS from "antd/locale/en_US";
import zhCN from "antd/locale/zh_CN";
import dayjs from "dayjs";
import type { Dayjs } from "dayjs";
import { ApiError, newRequestId, request } from "../api/client";
import { createItem, publishItem, updateItem } from "../api/items";
import CampusMapPicker from "../components/CampusMapPicker";
import PageHeader from "../components/PageHeader";
import { useLanguage } from "../i18n";
import type { Language } from "../i18n";
import type {
  Category,
  Color,
  DayPart,
  Item,
  ItemCreate,
  ItemPatch,
} from "../api/types";

type LostFormValues = Pick<
  ItemPatch,
  | "category"
  | "color"
  | "brand"
  | "description"
  | "occurred_on"
  | "day_part"
  | "visited_places"
  | "places_ordered"
  | "subscribe_matches"
>;
type DraftFields = Required<LostFormValues>;
type Intent = "save" | "publish";
type PendingWrite =
  | { kind: "create"; intent: Intent; payload: ItemCreate }
  | {
      kind: "update";
      intent: Intent;
      id: string;
      version: number;
      request_id: string;
      patch: ItemPatch;
    }
  | {
      kind: "publish";
      intent: "publish";
      id: string;
      version: number;
      request_id: string;
    };
type Notice = { type: "success" | "error" | "warning"; text: string };
type Props = {
  /** 由父页面提供当前用户的已有失物；切换记录时使用对应 id 作为组件 key。 */
  initialItem?: Item;
  /** 登录入口由集成页面决定，不在 B1 中约定路由。 */
  onLoginRequired?: () => void;
  /** 返回我的物品。 */
  onBack?: () => void;
};

const categoryOptions: { label: string; value: Category }[] = [
  { label: "耳机", value: "earphones" },
  { label: "校园卡", value: "campus_card" },
  { label: "钥匙", value: "keys" },
  { label: "水杯", value: "bottle" },
  { label: "书", value: "book" },
  { label: "衣物", value: "clothing" },
  { label: "电子产品", value: "electronics" },
  { label: "伞", value: "umbrella" },
  { label: "包", value: "bag" },
  { label: "其他", value: "other" },
  { label: "未知", value: "unknown" },
];

const colorOptions: { label: string; value: Color }[] = [
  { label: "黑", value: "black" },
  { label: "白", value: "white" },
  { label: "灰", value: "gray" },
  { label: "红", value: "red" },
  { label: "橙", value: "orange" },
  { label: "黄", value: "yellow" },
  { label: "绿", value: "green" },
  { label: "蓝", value: "blue" },
  { label: "紫", value: "purple" },
  { label: "粉", value: "pink" },
  { label: "棕", value: "brown" },
  { label: "多色", value: "multi" },
  { label: "未知", value: "unknown" },
];

const dayPartOptions: { label: string; value: DayPart }[] = [
  { label: "上午", value: "morning" },
  { label: "下午", value: "afternoon" },
  { label: "晚上", value: "evening" },
];

const fieldLabels: Record<keyof DraftFields, string> = {
  category: "类别",
  color: "颜色",
  brand: "品牌",
  description: "物品描述",
  occurred_on: "丢失日期",
  day_part: "丢失时段",
  visited_places: "去过的楼",
  places_ordered: "楼栋顺序设置",
  subscribe_matches: "通知设置",
};

// 只翻译界面文字；表单字段、枚举值和请求内容始终使用接口约定的值。
const english: Record<string, string> = {
  失物登记: "Report a lost item",
  当前状态: "Current status",
  草稿: "Draft",
  已发布: "Published",
  已找回: "Recovered",
  已关闭: "Closed",
  类别: "Category",
  颜色: "Color",
  品牌: "Brand",
  "品牌（可选）": "Brand (optional)",
  物品描述: "Item description",
  "物品描述（可选）": "Item description (optional)",
  丢失日期: "Date lost",
  丢失时段: "Time of day lost",
  去过的楼: "Buildings visited",
  按顺序去过的楼: "Buildings visited, in order",
  按点击顺序作为当天路线: "Use the click order as the route",
  楼栋顺序设置: "Building order setting",
  通知设置: "Notification setting",
  耳机: "Earphones",
  校园卡: "Campus card",
  钥匙: "Keys",
  水杯: "Water bottle",
  书: "Book",
  衣物: "Clothing",
  电子产品: "Electronics",
  伞: "Umbrella",
  包: "Bag",
  其他: "Other",
  未知: "Unknown",
  黑: "Black",
  白: "White",
  灰: "Gray",
  红: "Red",
  橙: "Orange",
  黄: "Yellow",
  绿: "Green",
  蓝: "Blue",
  紫: "Purple",
  粉: "Pink",
  棕: "Brown",
  多色: "Multicolor",
  上午: "Morning",
  下午: "Afternoon",
  晚上: "Evening",
  图书馆: "Library",
  "教学楼 A": "Teaching Building A",
  "教学楼 B": "Teaching Building B",
  一食堂: "Canteen 1",
  二食堂: "Canteen 2",
  宿舍区: "Dormitories",
  体育馆: "Gym",
  行政楼: "Administration Building",
  请选择类别: "Select a category",
  请选择颜色: "Select a color",
  例如物品的品牌名称: "Enter the item's brand",
  "颜色、型号、特征等": "Color, model, features and so on",
  请选择时段: "Select a time of day",
  请依次选择去过的楼: "Select buildings in the order you visited them",
  "按经过顺序选择，最多八栋。": "Select buildings in the order you visited them, up to eight.",
  按当天经过顺序填写: "In the order I visited them that day",
  有新候选时通知我: "Notify me when there is a new match",
  保存草稿: "Save draft",
  发布: "Publish",
  重试上次提交: "Retry last submission",
  刷新并载入服务器内容: "Reload the latest record",
  发布前请选择物品类别: "Select an item category before publishing",
  发布前请选择丢失日期: "Select the date lost before publishing",
  发布前请选择丢失时段: "Select the time of day lost before publishing",
  发布前请至少选择一栋去过的楼: "Select at least one visited building before publishing",
  "品牌最多填写 40 个字符": "Brand must be 40 characters or fewer",
  "物品描述最多填写 500 个字符": "Description must be 500 characters or fewer",
  请选择日期: "Select date",
  "请选择有效日期，格式为 YYYY-MM-DD": "Select a valid date in YYYY-MM-DD format",
  请选择有效时段: "Select a valid time of day",
  最多选择八栋楼: "Select no more than eight buildings",
  "请检查表单中标出的字段。": "Please check the highlighted fields.",
  "提交结果尚未确认，请点击“重试上次提交”。":
    'The submission result is uncertain. Click "Retry last submission".',
  "操作失败，请稍后再试。": "The action failed. Please try again later.",
  "物品已被更新，请载入最新记录并核对后再操作。刷新会替换当前填写内容。":
    "This item has changed. Reload and review the latest record before continuing. Reloading will replace your current input.",
  "提交字段不符合要求，请检查并修改。": "Some fields are invalid. Please check and correct them.",
  "请先登录，再继续操作。": "Please sign in before continuing.",
  "没有权限进行此操作。": "You do not have permission to perform this action.",
  "未找到该物品。": "The item was not found.",
  "该拾获物品已归还。": "This found item has already been returned.",
  "请求失败，请稍后再试。": "The request failed. Please try again later.",
  "没有待提交的操作。": "There is no pending submission.",
  "发布前请选择物品类别，并填写丢失日期、时段和至少一栋去过的楼。":
    "Before publishing, select a category, the date and time of day lost, and at least one visited building.",
  "尚未保存草稿。": "The draft has not been saved yet.",
  "当前状态不能发布。": "This item cannot be published in its current state.",
  "草稿已保存，但发布所需的信息尚未完整。":
    "The draft was saved, but some information required for publishing is missing.",
  "失物已发布。": "Your lost item has been published.",
  "草稿已保存。": "Draft saved.",
  "已载入最新记录，请核对后再操作。":
    "The latest record has been loaded. Review it before continuing.",
  "此页面用于失物登记，请打开对应的拾获页面。":
    "This page is for lost items. Please open the found-item page for this record.",
  返回我的物品: "Back to my items",
  物品信息: "Item details",
  时间与地点: "When and where",
  通知: "Notifications",
  新建: "New",
  "发布前需填类别、日期、时段和至少一栋楼。":
    "To publish: category, date, time of day and at least one building.",
};

// 服务端字段错误也使用同一组翻译，切换语言时保留并翻译已经显示的错误。
for (const label of Object.values(fieldLabels)) {
  english[label + "不能为空"] = english[label] + " is required";
  english[label + "超过允许的长度或数量"] = english[label] + " exceeds the length or count limit";
  english[label + "的内容不合法"] = english[label] + " is invalid";
}
const chinese = Object.fromEntries(Object.entries(english).map(([zh, en]) => [en, zh]));

function translate(text: string, language: Language): string {
  const original = chinese[text] ?? text;
  return language === "en" ? (english[original] ?? original) : original;
}

function isFieldName(name: string): name is keyof DraftFields {
  return Object.hasOwn(fieldLabels, name);
}

function toFields(values: LostFormValues): DraftFields {
  return {
    category:
      values.category == null
        ? null
        : categoryOptions.some((option) => option.value === values.category)
          ? values.category
          : "unknown",
    color:
      values.color == null
        ? null
        : colorOptions.some((option) => option.value === values.color)
          ? values.color
          : "unknown",
    brand: values.brand?.trim() || null,
    description: values.description?.trim() || null,
    occurred_on: values.occurred_on || null,
    day_part: values.day_part ?? null,
    visited_places: values.visited_places?.length ? [...values.visited_places] : null,
    places_ordered: values.places_ordered ?? true,
    subscribe_matches: values.subscribe_matches ?? true,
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

function publishErrors(fields: DraftFields, language: Language = "zh") {
  const errors: { name: keyof DraftFields; errors: string[] }[] = [];
  if (!fields.category) errors.push({ name: "category", errors: ["发布前请选择物品类别"] });
  if (!fields.occurred_on) errors.push({ name: "occurred_on", errors: ["发布前请选择丢失日期"] });
  if (!fields.day_part) errors.push({ name: "day_part", errors: ["发布前请选择丢失时段"] });
  if (!fields.visited_places?.length) {
    errors.push({
      name: "visited_places",
      errors: ["发布前请至少选择一栋去过的楼"],
    });
  }
  return errors.map((field) => ({
    ...field,
    errors: field.errors.map((error) => translate(error, language)),
  }));
}

function isFormError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "errorFields" in error;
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

export default function LostFormPage({ initialItem, onLoginRequired, onBack }: Props) {
  const [form] = Form.useForm<LostFormValues>();
  const { language } = useLanguage();
  const t = (text: string) => translate(text, language);
  const [item, setItem] = useState<Item | null>(initialItem ?? null);
  const itemRef = useRef<Item | null>(initialItem ?? null);
  const [pending, setPending] = useState<PendingWrite | null>(null);
  const pendingRef = useRef<PendingWrite | null>(null);
  const [busy, setBusy] = useState<Intent | "refresh" | null>(null);
  const busyRef = useRef(false);
  const [needsRefresh, setNeedsRefresh] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const editable = item === null || (item.type === "lost" && item.status === "draft");

  // 切换语言时只重写已经显示的错误，不触碰没有错误的字段。
  useEffect(() => {
    const fields = form.getFieldsError().filter((field) => field.errors.length > 0);
    if (fields.length === 0) return;
    form.setFields(
      fields.flatMap(({ name, errors }) => {
        const field = name[0];
        return typeof field === "string" && isFieldName(field)
          ? [{ name: field, errors: errors.map((error) => translate(error, language)) }]
          : [];
      }),
    );
  }, [form, language]);

  function localizedOptions<T extends string>(options: { label: string; value: T }[]) {
    return options.map((option) => ({ ...option, label: t(option.label) }));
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
      setNotice({
        type: "warning",
        text: "提交结果尚未确认，请点击“重试上次提交”。",
      });
      return;
    }
    if (!(error instanceof ApiError)) {
      setNotice({
        type: "error",
        text:
          error instanceof Error && Object.hasOwn(english, error.message)
            ? error.message
            : "操作失败，请稍后再试。",
      });
      return;
    }

    rememberPending(null);
    if (error.code === "version_conflict" || error.code === "invalid_state") {
      setNeedsRefresh(true);
      setNotice({
        type: "warning",
        text: "物品已被更新，请载入最新记录并核对后再操作。刷新会替换当前填写内容。",
      });
      return;
    }
    if (error.code === "validation_error") {
      const fieldErrors = new Map<keyof DraftFields, string[]>();
      for (const field of error.fields ?? []) {
        const name = field.name.split(".")[0];
        if (!isFieldName(name)) continue;
        const label = fieldLabels[name as keyof DraftFields];
        const text =
          field.code === "required"
            ? label + "不能为空"
            : field.code === "too_long"
              ? label + "超过允许的长度或数量"
              : label + "的内容不合法";
        fieldErrors.set(name, [...(fieldErrors.get(name) ?? []), t(text)]);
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
    } else {
      result = await publishItem(operation.id, operation.version, operation.request_id);
    }
    rememberItem(result);
    rememberPending(null);
    return result;
  }

  async function submit(intent: Intent, retry = false) {
    if (busyRef.current || needsRefresh) return;
    if (pendingRef.current !== null && !retry) return;
    if (retry && pendingRef.current === null) return;
    const current = itemRef.current;
    if (!retry && current !== null && (current.type !== "lost" || current.status !== "draft"))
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
          const errors = publishErrors(fields, language);
          if (errors.length) {
            form.setFields(errors);
            form.scrollToField(errors[0].name);
            setNotice({
              type: "error",
              text: "发布前请选择物品类别，并填写丢失日期、时段和至少一栋去过的楼。",
            });
            return;
          }
        }
        if (record === null) {
          rememberPending({
            kind: "create",
            intent,
            payload: {
              ...fields,
              type: "lost",
              request_id: newRequestId(),
              found_place: null,
              place_note: null,
              image_id: null,
            },
          });
        } else {
          const patch = changesFrom(fields, record);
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
        const errors = publishErrors(toFields(record), language);
        if (errors.length) {
          form.setFields(errors);
          setNotice({
            type: "error",
            text: "草稿已保存，但发布所需的信息尚未完整。",
          });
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
        text: intent === "publish" ? "失物已发布。" : "草稿已保存。",
      });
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
      form.setFieldsValue({
        ...toFields(latest),
        visited_places: latest.visited_places ?? [],
      });
      setNeedsRefresh(false);
      setNotice({ type: "success", text: "已载入最新记录，请核对后再操作。" });
    } catch (error) {
      handleError(error);
    } finally {
      busyRef.current = false;
      setBusy(null);
    }
  }

  const actionsDisabled = busy !== null || pending !== null || needsRefresh || !editable;
  const statusText =
    item === null
      ? null
      : {
          draft: "草稿",
          open: "已发布",
          returned: "已找回",
          closed: "已关闭",
        }[item.status];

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
        title={t("失物登记")}
        extra={
          <Space wrap>
            <Tag color={statusTone}>{item === null ? t("新建") : t(statusText ?? "新建")}</Tag>
            {onBack && (
              <Button icon={<ArrowLeftOutlined />} onClick={onBack}>
                {t("返回我的物品")}
              </Button>
            )}
          </Space>
        }
      />

      {item?.type === "found" && (
        <Alert
          type="error"
          showIcon
          message={t("此页面用于失物登记，请打开对应的拾获页面。")}
          style={{ marginBottom: 16 }}
        />
      )}
      {notice && (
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
          message={t("物品已被更新，请载入最新记录并核对后再操作。刷新会替换当前填写内容。")}
          action={
            <Button
              size="small"
              onClick={refreshItem}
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
        initialValues={{
          ...toFields(initialItem ?? {}),
          visited_places: initialItem?.visited_places ?? [],
        }}
        disabled={actionsDisabled}
        onValuesChange={(changed: LostFormValues) => {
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
            <Card className="clf-section-card" title={t("物品信息")}>
              <div className="clf-field-grid">
                <Form.Item name="category" label={t("类别")}>
                  <Select<Category>
                    options={localizedOptions(categoryOptions)}
                    placeholder={t("请选择类别")}
                    allowClear
                  />
                </Form.Item>
                <Form.Item name="color" label={t("颜色")}>
                  <Select<Color>
                    options={localizedOptions(colorOptions)}
                    placeholder={t("请选择颜色")}
                    allowClear
                  />
                </Form.Item>
                <Form.Item
                  className="clf-field-wide"
                  name="brand"
                  label={t("品牌（可选）")}
                  rules={[{ max: 40, message: t("品牌最多填写 40 个字符") }]}
                >
                  <Input placeholder={t("例如物品的品牌名称")} maxLength={40} showCount />
                </Form.Item>
                <Form.Item
                  className="clf-field-wide"
                  name="description"
                  label={t("物品描述（可选）")}
                  rules={[{ max: 500, message: t("物品描述最多填写 500 个字符") }]}
                >
                  <Input.TextArea
                    placeholder={t("颜色、型号、特征等")}
                    rows={4}
                    maxLength={500}
                    showCount
                  />
                </Form.Item>
              </div>
            </Card>

            <Card className="clf-section-card" title={t("时间与地点")}>
              <div className="clf-field-grid">
                <Form.Item
                  name="occurred_on"
                  label={t("丢失日期")}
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
                  />
                </Form.Item>
                <Form.Item
                  name="day_part"
                  label={t("丢失时段")}
                  rules={[
                    {
                      type: "enum",
                      enum: dayPartOptions.map((option) => option.value),
                      message: t("请选择有效时段"),
                    },
                  ]}
                >
                  <Select<DayPart>
                    options={localizedOptions(dayPartOptions)}
                    placeholder={t("请选择时段")}
                    allowClear
                  />
                </Form.Item>
                <Form.Item
                  className="clf-field-wide"
                  name="visited_places"
                  label={t("去过的楼")}
                  rules={[{ type: "array", max: 8, message: t("最多选择八栋楼") }]}
                >
                  <CampusMapPicker mode="multiple" disabled={actionsDisabled} />
                </Form.Item>
                <Form.Item className="clf-field-wide" name="places_ordered" valuePropName="checked">
                  <Checkbox>{t("按点击顺序作为当天路线")}</Checkbox>
                </Form.Item>
              </div>
            </Card>

            <Card className="clf-section-card" title={t("通知")}>
              <Form.Item name="subscribe_matches" valuePropName="checked" style={{ marginBottom: 0 }}>
                <Checkbox>{t("有新候选时通知我")}</Checkbox>
              </Form.Item>
            </Card>
          </div>

          <aside className="clf-form-aside">
            <Card className="clf-section-card" title={t("发布")}>
              <p className="clf-hint" style={{ marginBottom: 14 }}>
                {t("发布前需填类别、日期、时段和至少一栋楼。")}
              </p>
              <Space direction="vertical" size={10} style={{ width: "100%" }}>
                <Button
                  type="primary"
                  block
                  htmlType="button"
                  onClick={() => void submit("publish")}
                  loading={busy === "publish"}
                  disabled={actionsDisabled}
                >
                  {t("发布")}
                </Button>
                <Button
                  block
                  htmlType="button"
                  onClick={() => void submit("save")}
                  loading={busy === "save"}
                  disabled={actionsDisabled}
                >
                  {t("保存草稿")}
                </Button>
                {pending && (
                  <Button
                    block
                    htmlType="button"
                    onClick={() => void submit(pending.intent, true)}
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
