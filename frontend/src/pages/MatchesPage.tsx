import {
  Alert,
  Button,
  Card,
  Input,
  Modal,
  Skeleton,
  Space,
  Tag,
  Typography,
} from "antd";
import {
  ArrowLeftOutlined,
  CalendarOutlined,
  ClockCircleOutlined,
  EnvironmentOutlined,
  PictureOutlined,
} from "@ant-design/icons";
import { useEffect, useState } from "react";

import { ApiError, newRequestId } from "../api/client";
import { submitClaim } from "../api/claims";
import { loadMatches } from "../api/matches";
import { createReport } from "../api/reports";
import type { Category, ClaimResult, Color, DayPart, FoundPlaceCode, Item } from "../api/types";
import EmptyBoxArt from "../components/EmptyBoxArt";
import PageHeader from "../components/PageHeader";
import { translate, useLanguage } from "../i18n";
import type { Language } from "../i18n";
import {
  categoryLabels,
  colorLabels,
  dayPartLabels,
  foundPlaceLabel,
  reasonLabels,
} from "../labels";

/**
 * C 组：候选与已找回。
 * 失主发布失物后，在这里查看候选拾获并标记「已找回」或「没找到」。
 * 仅通过 matches.ts 和 claims.ts 发请求，不各自实现 fetch。
 * Match 的完整形状在 types.ts 里是 unknown[]，这里与 notifications.ts 一样本地定义并断言。
 */

type Reason = {
  code: "category" | "color" | "place" | "time" | "brand" | "keyword";
  points: number;
  text: string;
};

type PublicItem = {
  item_id: string;
  type: "lost" | "found";
  category: Category | null;
  color: Color | null;
  place_code: FoundPlaceCode | null;
  place_note: string | null;
  occurred_on: string | null;
  day_part: DayPart | null;
  image_id: string | null;
};

type Match = {
  id: string;
  lost_item_id: string;
  found_item_id: string;
  score: number;
  score_max: number;
  notify: boolean;
  reasons: Reason[];
  conflicts: Reason[];
  counterpart: PublicItem;
};

type ClaimedState = Record<string, ClaimResult>;

type Props = {
  /** 失主已发布的失物记录。本页用它作为 lost_item_id 查询候选并提交找回。 */
  item: Item;
  /** 未登录时由集成页决定跳转，不在本页约定路由。 */
  onLoginRequired?: () => void;
  /** 返回我的物品。 */
  onBack?: () => void;
};

const resultLabels: Record<Language, Record<ClaimResult, string>> = {
  zh: { returned: "已找回", not_found: "没找到" },
  en: { returned: "Recovered", not_found: "Not found" },
};

/** 只翻译界面文案；枚举值始终使用接口约定的英文。 */
const english: Record<string, string> = {
  候选与已找回: "Matches and recovery",
  "候选加载失败，请稍后重试。": "Failed to load matches. Please try again later.",
  没有候选: "No matches yet",
  "正在加载候选…": "Loading matches...",
  为什么像: "Why it matches",
  冲突: "Conflicts",
  类别: "Category",
  颜色: "Color",
  地点: "Place",
  日期: "Date",
  时段: "Time of day",
  位置备注: "Location note",
  已找回: "Recovered",
  没找到: "Not found",
  "已提交：已找回。": "Submitted: recovered.",
  "已提交：未找到。": "Submitted: not found.",
  "该拾获已被标记为已找回。": "This found item has already been returned.",
  "操作失败，请稍后重试。": "The action failed. Please try again later.",
  "这条记录不是失物，无法查看候选。":
    "This record is not a lost item, so there are no matches to show.",
  "请先登录后再操作。": "Please sign in before continuing.",
  "匹配分数仅用于排序，不作为领回判定。":
    "The match score is for ordering only and is not proof of ownership.",
  界面语言: "Interface language",
  举报: "Report",
  已举报: "Reported",
  举报这条物品: "Report this item",
  举报理由: "Reason for reporting",
  "请输入 1–200 字的举报理由。": "Enter a reason of 1–200 characters.",
  "已提交举报，管理员会处理。": "Report submitted. An administrator will review it.",
  "举报失败，请稍后重试。": "Could not submit the report. Please try again later.",
  取消: "Cancel",
  提交举报: "Submit report",
  返回我的物品: "Back to my items",
  "有新候选时会通知你。": "We will notify you when a new match appears.",
  暂无图片: "No photo",
  查看图片: "View photo",
  "这条拾获已标记为已找回": "This found item has been marked as returned.",
};

function scoreLabel(score: number, language: Language): string {
  return language === "en"
    ? `Match score ${score}/100, for ordering only`
    : `匹配分 ${score}/100，仅用于排序`;
}

function reasonText(reason: Reason, language: Language): string {
  if (language === "zh") return reason.text;
  return reasonLabels[language][reason.code] ?? reason.text;
}

function Thumbnail({
  imageId,
  alt,
  emptyLabel,
  viewLabel,
}: {
  imageId: string | null;
  alt: string;
  emptyLabel: string;
  viewLabel: string;
}) {
  const [hidden, setHidden] = useState(false);
  if (imageId === null || hidden) {
    return (
      <div className="clf-match-thumb">
        <PictureOutlined style={{ fontSize: 28 }} />
        <span>{emptyLabel}</span>
      </div>
    );
  }
  return (
    <a
      className="clf-match-thumb"
      href={`/api/v1/files/${encodeURIComponent(imageId)}`}
      target="_blank"
      rel="noreferrer"
      title={viewLabel}
      aria-label={viewLabel}
    >
      <img src={`/api/v1/files/${encodeURIComponent(imageId)}`} alt={alt} loading="lazy" onError={() => setHidden(true)} />
    </a>
  );
}

export default function MatchesPage({ item, onLoginRequired, onBack }: Props) {
  const { language } = useLanguage();
  const t = (text: string) => translate(text, language, english);
  const [matches, setMatches] = useState<Match[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [claimed, setClaimed] = useState<ClaimedState>({});
  const [claiming, setClaiming] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [reporting, setReporting] = useState<Match | null>(null);
  const [reportReason, setReportReason] = useState("");
  const [reportRequestId, setReportRequestId] = useState("");
  const [reportError, setReportError] = useState<string | null>(null);
  const [reportBusy, setReportBusy] = useState(false);
  const [reported, setReported] = useState<Record<string, boolean>>({});

  const isLost = item.type === "lost";

  useEffect(() => {
    if (!isLost) return;
    let cancelled = false;
    async function run() {
      setLoading(true);
      setLoadError(null);
      try {
        const list = await loadMatches(item.id);
        if (!cancelled) setMatches(list.matches as Match[]);
      } catch {
        if (!cancelled) setLoadError("候选加载失败，请稍后重试。");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void run();
    return () => {
      cancelled = true;
    };
  }, [item.id, isLost]);

  async function handleClaim(match: Match, result: ClaimResult) {
    setClaiming(match.found_item_id);
    setNotice(null);
    try {
      await submitClaim(item.id, match.found_item_id, result);
      setClaimed((prev) => ({ ...prev, [match.found_item_id]: result }));
      setNotice({
        type: "success",
        text: result === "returned" ? "已提交：已找回。" : "已提交：未找到。",
      });
    } catch (error) {
      if (error instanceof ApiError && error.code === "unauthenticated") {
        setNotice({ type: "error", text: "请先登录后再操作。" });
        onLoginRequired?.();
        return;
      }
      if (error instanceof ApiError && error.code === "found_already_returned") {
        setClaimed((prev) => ({ ...prev, [match.found_item_id]: "returned" }));
        setNotice({ type: "error", text: "该拾获已被标记为已找回。" });
        return;
      }
      setNotice({ type: "error", text: "操作失败，请稍后重试。" });
    } finally {
      setClaiming(null);
    }
  }

  function openReport(match: Match) {
    setReportReason("");
    setReportRequestId(newRequestId());
    setReportError(null);
    setReporting(match);
  }

  function closeReport() {
    if (reportBusy) return;
    setReporting(null);
    setReportReason("");
    setReportError(null);
  }

  async function submitReport() {
    if (reporting === null || reportBusy) return;
    const reason = reportReason.trim();
    if (reason.length < 1 || Array.from(reason).length > 200) {
      setReportError("请输入 1–200 字的举报理由。");
      return;
    }
    setReportBusy(true);
    setReportError(null);
    const itemId = reporting.counterpart.item_id;
    try {
      await createReport(itemId, reason, reportRequestId || newRequestId());
      setReported((previous) => ({ ...previous, [itemId]: true }));
      setReporting(null);
      setReportReason("");
      setNotice({ type: "success", text: "已提交举报，管理员会处理。" });
    } catch (error) {
      if (error instanceof ApiError && error.code === "unauthenticated") {
        setReportError("请先登录后再操作。");
        onLoginRequired?.();
        return;
      }
      setReportError("举报失败，请稍后重试。");
    } finally {
      setReportBusy(false);
    }
  }

  return (
    <section>
      <PageHeader
        title={t("候选与已找回")}
        extra={
          onBack ? (
            <Button icon={<ArrowLeftOutlined />} onClick={onBack}>
              {t("返回我的物品")}
            </Button>
          ) : undefined
        }
      />

      {notice && (
        <Alert
          type={notice.type}
          showIcon
          message={t(notice.text)}
          style={{ marginBottom: 16 }}
        />
      )}

      {!isLost ? (
        <Alert type="error" showIcon message={t("这条记录不是失物，无法查看候选。")} />
      ) : loading ? (
        <div className="clf-item-grid" aria-busy="true" aria-label={t("正在加载候选…")}>
          {[0, 1].map((key) => (
            <Card key={key} className="clf-match-card">
              <Skeleton active paragraph={{ rows: 4 }} />
            </Card>
          ))}
        </div>
      ) : loadError ? (
        <Alert type="error" showIcon message={t(loadError)} />
      ) : matches === null || matches.length === 0 ? (
        <div className="clf-empty">
          <EmptyBoxArt />
          <h3 className="clf-empty-title">{t("没有候选")}</h3>
          <p className="clf-empty-desc">{t("有新候选时会通知你。")}</p>
        </div>
      ) : (
        <Space direction="vertical" size={16} style={{ width: "100%" }}>
          {matches.map((match) => {
            const counterpart = match.counterpart;
            const claimResult = claimed[match.found_item_id];
            const place = counterpart.place_code
              ? foundPlaceLabel(counterpart.place_code, language)
              : null;
            return (
              <Card key={match.id} className="clf-match-card">
                <div className="clf-match-grid">
                  <Thumbnail
                    imageId={counterpart.image_id}
                    alt={t("查看图片")}
                    emptyLabel={t("暂无图片")}
                    viewLabel={t("查看图片")}
                  />
                  <div>
                    <span className="clf-score">{scoreLabel(match.score, language)}</span>

                    <Space size={[6, 6]} wrap style={{ marginTop: 10 }}>
                      <Tag>
                        {counterpart.category
                          ? categoryLabels[language][counterpart.category]
                          : "—"}
                      </Tag>
                      <Tag>
                        {counterpart.color ? colorLabels[language][counterpart.color] : "—"}
                      </Tag>
                      {place && (
                        <Tag icon={<EnvironmentOutlined />} style={{ whiteSpace: "normal" }}>
                          {place}
                          {counterpart.place_note ? ` · ${counterpart.place_note}` : ""}
                        </Tag>
                      )}
                      {counterpart.occurred_on && (
                        <Tag icon={<CalendarOutlined />}>{counterpart.occurred_on}</Tag>
                      )}
                      {counterpart.day_part && (
                        <Tag icon={<ClockCircleOutlined />}>
                          {dayPartLabels[language][counterpart.day_part]}
                        </Tag>
                      )}
                    </Space>

                    {match.reasons.length > 0 && (
                      <div style={{ marginTop: 14 }}>
                        <Typography.Text strong>{t("为什么像")}</Typography.Text>
                        <ul className="clf-reason-list">
                          {match.reasons.map((reason) => (
                            <li key={`${reason.code}-${reason.text}`}>
                              <span
                                className={`clf-reason-points${
                                  reason.points < 0 ? " clf-reason-points--negative" : ""
                                }`}
                              >
                                {reason.points >= 0 ? `+${reason.points}` : reason.points}
                              </span>
                              <span>{reasonText(reason, language)}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {match.conflicts.length > 0 && (
                      <div className="clf-conflict">
                        <strong>{t("冲突")}</strong>
                        <ul className="clf-reason-list" style={{ marginTop: 4 }}>
                          {match.conflicts.map((reason) => (
                            <li key={`${reason.code}-${reason.text}`}>
                              <span className="clf-reason-points clf-reason-points--negative">
                                {reason.points}
                              </span>
                              <span>{reasonText(reason, language)}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    <div className="clf-item-actions" style={{ marginTop: 18 }}>
                      <Space wrap>
                        {claimResult ? (
                          <Tag color={claimResult === "returned" ? "green" : "default"}>
                            {resultLabels[language][claimResult]}
                          </Tag>
                        ) : (
                          <>
                            <Button
                              type="primary"
                              loading={claiming === match.found_item_id}
                              onClick={() => void handleClaim(match, "returned")}
                            >
                              {t("已找回")}
                            </Button>
                            <Button
                              loading={claiming === match.found_item_id}
                              onClick={() => void handleClaim(match, "not_found")}
                            >
                              {t("没找到")}
                            </Button>
                          </>
                        )}
                      </Space>
                      {reported[counterpart.item_id] ? (
                        <Tag>{t("已举报")}</Tag>
                      ) : (
                        <Button type="link" danger onClick={() => openReport(match)}>
                          {t("举报")}
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              </Card>
            );
          })}
        </Space>
      )}

      {isLost && (
        <Typography.Paragraph type="secondary" style={{ marginTop: 16 }}>
          {t("匹配分数仅用于排序，不作为领回判定。")}
        </Typography.Paragraph>
      )}

      <Modal
        title={t("举报这条物品")}
        open={reporting !== null}
        onCancel={closeReport}
        onOk={() => void submitReport()}
        okText={t("提交举报")}
        cancelText={t("取消")}
        confirmLoading={reportBusy}
        okButtonProps={{ danger: true, disabled: !reportReason.trim() || reportBusy }}
        cancelButtonProps={{ disabled: reportBusy }}
        maskClosable={!reportBusy}
        closable={!reportBusy}
      >
        {reportError && (
          <Alert type="error" showIcon message={t(reportError)} style={{ marginBottom: 12 }} />
        )}
        <Typography.Paragraph type="secondary">{t("举报理由")}（1–200）</Typography.Paragraph>
        <Input.TextArea
          aria-label={t("举报理由")}
          value={reportReason}
          rows={4}
          maxLength={200}
          showCount
          disabled={reportBusy}
          onChange={(event) => {
            setReportReason(event.target.value);
            setReportError(null);
          }}
        />
      </Modal>
    </section>
  );
}
