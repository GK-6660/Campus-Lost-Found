import { useEffect, useRef, useState } from "react";
import { Alert, Button, Card, Input, Modal, Skeleton, Space, Tag, Typography } from "antd";

import { loadReports, takedown } from "../api/admin";
import { loadMe } from "../api/auth";
import { ApiError, request } from "../api/client";
import type { Item } from "../api/types";
import EmptyBoxArt from "../components/EmptyBoxArt";
import PageHeader from "../components/PageHeader";
import { describeError, translate, useLanguage } from "../i18n";
import { categoryLabels, statusLabels } from "../labels";

type Report = {
  id: string;
  item_id: string;
  reason: string;
  created_at: string;
  status: "open" | "closed";
};

const english: Record<string, string> = {
  举报管理: "Report management",
  "处理举报并下架违规物品。管理员不判定归属。":
    "Review reports and take down inappropriate items. Administrators do not decide ownership.",
  需要管理员权限: "Administrator access required",
  "用管理员账号登录后才能处理举报。":
    "Sign in with an administrator account to manage reports.",
  检查权限失败: "Could not check access",
  重试: "Retry",
  刷新列表: "Refresh list",
  正在加载举报: "Loading reports",
  没有待处理举报: "No pending reports",
  待处理: "Open",
  已关闭: "Closed",
  举报时间: "Reported",
  举报编号: "Report ID",
  物品编号: "Item ID",
  举报理由: "Report reason",
  查看并下架: "Review and take down",
  下架物品: "Take down item",
  类别: "Category",
  描述: "Description",
  状态: "Status",
  版本: "Version",
  未填写: "Not provided",
  重新读取物品: "Reload item",
  下架原因: "Takedown reason",
  "必填，1–200 个字符": "Required, 1–200 characters",
  "下架后物品关闭，相关举报关闭，并通知主人。":
    "This closes the item and related reports, and notifies the owner.",
  确认下架: "Take down",
  取消: "Cancel",
  "请输入 1–200 个字的下架原因。": "Enter a takedown reason of 1–200 characters.",
  "物品已下架，相关举报已关闭。":
    "Item taken down. All open reports for this item have been closed.",
  "该物品已经关闭，请刷新举报列表。":
    "This item is already closed. Refresh the report list.",
  "下架失败，请稍后重试。": "Takedown failed. Please try again later.",
  "结果尚未确认，请重新读取物品后再试。":
    "The result could not be confirmed. Reload the item and review before trying again.",
  "无法连接，请再试一次。": "Unable to connect. Please try again.",
};

function isReport(value: unknown): value is Report {
  if (typeof value !== "object" || value === null) return false;
  const report = value as Record<string, unknown>;
  return (
    ["id", "item_id", "reason", "created_at"].every((key) => typeof report[key] === "string") &&
    (report.status === "open" || report.status === "closed")
  );
}

function errorText(error: unknown, language: "zh" | "en"): string {
  if (error instanceof ApiError) return describeError(error, language);
  return language === "zh" ? "无法连接，请再试一次。" : "Unable to connect. Please try again.";
}

function formatDateTime(value: string, language: "zh" | "en"): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString(language === "zh" ? "zh-CN" : "en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

/** D：管理端。查看待处理举报并下架物品。 */
export default function AdminPage() {
  const { language } = useLanguage();
  const t = (text: string) => translate(text, language, english);
  const [access, setAccess] = useState<"checking" | "admin" | "denied" | "error">("checking");
  const [reports, setReports] = useState<Report[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [selected, setSelected] = useState<Report | null>(null);
  const [item, setItem] = useState<Item | null>(null);
  const [reason, setReason] = useState("");
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [mustReload, setMustReload] = useState(false);
  const sending = useRef(false);
  const selection = useRef(0);
  const generation = useRef(0);

  function checkAccess(caught: unknown) {
    if (caught instanceof ApiError && (caught.status === 401 || caught.status === 403)) {
      setAccess("denied");
      setReports([]);
      setSelected(null);
      setItem(null);
      return true;
    }
    return false;
  }

  async function refreshReports() {
    setLoading(true);
    setError(null);
    try {
      const result = await loadReports();
      if (!Array.isArray(result.items) || !result.items.every(isReport)) {
        throw new Error("Invalid report response");
      }
      setReports(result.items.filter((report) => report.status === "open"));
    } catch (caught) {
      if (!checkAccess(caught)) setError(errorText(caught, language));
    } finally {
      setLoading(false);
    }
  }

  async function start() {
    const current = ++generation.current;
    setAccess("checking");
    setError(null);
    try {
      const user = await loadMe();
      if (current !== generation.current) return;
      if (user.role !== "admin") {
        setAccess("denied");
        return;
      }
      setAccess("admin");
      await refreshReports();
    } catch (caught) {
      if (current !== generation.current) return;
      if (!checkAccess(caught)) {
        setAccess("error");
        setError(errorText(caught, language));
      }
    }
  }

  useEffect(() => {
    void start();
    return () => {
      generation.current++;
      selection.current++;
    };
    // 初次挂载检查一次权限；StrictMode 的重复挂载由 generation 处理。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function readItem(report: Report) {
    const current = ++selection.current;
    setItem(null);
    setDetailLoading(true);
    setDetailError(null);
    setMustReload(false);
    try {
      // 举报里没有版本号，读取当前物品，避免猜测。
      const latest = await request<Item>("/items/" + encodeURIComponent(report.item_id));
      if (current !== selection.current) return;
      if (latest.id !== report.item_id || !Number.isInteger(latest.version)) {
        throw new Error("Invalid item response");
      }
      setItem(latest);
      if (latest.status === "closed") setDetailError(t("该物品已经关闭，请刷新举报列表。"));
    } catch (caught) {
      if (current !== selection.current) return;
      if (!checkAccess(caught)) setDetailError(errorText(caught, language));
    } finally {
      if (current === selection.current) setDetailLoading(false);
    }
  }

  function closeDialog() {
    if (sending.current) return;
    selection.current++;
    setSelected(null);
    setItem(null);
    setReason("");
  }

  async function submit() {
    const trimmed = reason.trim();
    if (sending.current || !selected || !item || mustReload || item.status === "closed") return;
    if (!trimmed || Array.from(trimmed).length > 200) {
      setDetailError(t("请输入 1–200 个字的下架原因。"));
      return;
    }
    sending.current = true;
    setBusy(true);
    setDetailError(null);
    try {
      await takedown(item.id, item.version, trimmed);
      // 一次下架关闭该物品的所有待处理举报。
      setReports((previous) => previous.filter((report) => report.item_id !== item.id));
      setSelected(null);
      setItem(null);
      setReason("");
      setSuccess("物品已下架，相关举报已关闭。");
    } catch (caught) {
      if (!checkAccess(caught)) {
        setMustReload(true);
        setDetailError(
          `${errorText(caught, language)} ${t("结果尚未确认，请重新读取物品后再试。")}`,
        );
      }
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  if (access === "checking") {
    return (
      <div aria-busy="true">
        <PageHeader title={t("举报管理")} />
        <Card>
          <Skeleton active paragraph={{ rows: 3 }} />
        </Card>
      </div>
    );
  }

  if (access === "denied") {
    return (
      <Alert
        type="warning"
        showIcon
        message={t("需要管理员权限")}
        description={t("用管理员账号登录后才能处理举报。")}
      />
    );
  }

  if (access === "error") {
    return (
      <Card>
        <Space direction="vertical" size={16} style={{ width: "100%" }}>
          <Alert type="error" showIcon message={error} />
          <Button onClick={() => void start()}>{t("重试")}</Button>
        </Space>
      </Card>
    );
  }

  return (
    <section>
      <PageHeader
        title={t("举报管理")}
        description={t("处理举报并下架违规物品。管理员不判定归属。")}
        extra={
          <Button loading={loading} disabled={busy} onClick={() => void refreshReports()}>
            {t("刷新列表")}
          </Button>
        }
      />

      <Space direction="vertical" size={16} style={{ width: "100%" }}>
        {success && (
          <Alert
            type="success"
            showIcon
            message={t(success)}
            closable
            onClose={() => setSuccess(null)}
          />
        )}
        {error && <Alert type="error" showIcon message={error} />}

        {loading ? (
          <div className="clf-item-grid" aria-busy="true" aria-label={t("正在加载举报")}>
            {[0, 1].map((key) => (
              <Card key={key} className="clf-report-card">
                <Skeleton active paragraph={{ rows: 3 }} />
              </Card>
            ))}
          </div>
        ) : reports.length === 0 ? (
          <div className="clf-empty">
            <EmptyBoxArt />
            <h3 className="clf-empty-title">{t("没有待处理举报")}</h3>
          </div>
        ) : (
          <div className="clf-item-grid">
            {reports.map((report) => (
              <Card key={report.id} className="clf-report-card">
                <div className="clf-item-top">
                  <Tag color="processing">{t("待处理")}</Tag>
                  <Typography.Text type="secondary">
                    {t("举报时间")}: {formatDateTime(report.created_at, language)}
                  </Typography.Text>
                </div>
                <Typography.Paragraph
                  style={{
                    margin: "12px 0 6px",
                    whiteSpace: "pre-wrap",
                    overflowWrap: "anywhere",
                    fontSize: 15,
                  }}
                >
                  {report.reason}
                </Typography.Paragraph>
                <div className="clf-report-meta">
                  <span>{t("举报编号")}: {report.id}</span>
                  <span>{t("物品编号")}: {report.item_id}</span>
                </div>
                <div style={{ marginTop: 14 }}>
                  <Button
                    danger
                    onClick={() => {
                      setSelected(report);
                      setReason("");
                      setSuccess(null);
                      void readItem(report);
                    }}
                  >
                    {t("查看并下架")}
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        )}
      </Space>

      <Modal
        title={t("下架物品")}
        open={selected !== null}
        onCancel={closeDialog}
        onOk={() => void submit()}
        okText={t("确认下架")}
        cancelText={t("取消")}
        confirmLoading={busy}
        okButtonProps={{
          danger: true,
          disabled:
            !item ||
            detailLoading ||
            mustReload ||
            item.status === "closed" ||
            !reason.trim() ||
            Array.from(reason.trim()).length > 200,
        }}
        cancelButtonProps={{ disabled: busy }}
        closable={!busy}
        maskClosable={!busy}
        keyboard={!busy}
      >
        {selected && (
          <Typography.Paragraph style={{ overflowWrap: "anywhere" }}>
            {t("举报理由")}: {selected.reason}
          </Typography.Paragraph>
        )}
        {detailError && (
          <Alert type="error" showIcon message={detailError} style={{ marginBottom: 16 }} />
        )}

        {detailLoading && <Skeleton active paragraph={{ rows: 2 }} />}
        {item && (
          <>
            <div className="clf-report-meta" style={{ marginBottom: 12 }}>
              <span>
                {t("类别")}:{" "}
                {item.category ? categoryLabels[language][item.category] : t("未填写")}
              </span>
              <span>
                {t("状态")}: {statusLabels[language][item.status]}
              </span>
              <span>
                {t("版本")}: {item.version}
              </span>
            </div>
            <Typography.Paragraph style={{ overflowWrap: "anywhere" }}>
              {t("描述")}: {item.description ?? t("未填写")}
            </Typography.Paragraph>
          </>
        )}
        {selected && (
          <Button
            disabled={busy || detailLoading}
            onClick={() => void readItem(selected)}
            style={{ marginBottom: 16 }}
          >
            {t("重新读取物品")}
          </Button>
        )}

        <label htmlFor="takedown-reason" style={{ display: "block", marginBottom: 6 }}>
          {t("下架原因")} · {t("必填，1–200 个字符")}
        </label>
        <Input.TextArea
          id="takedown-reason"
          value={reason}
          disabled={busy}
          rows={4}
          showCount
          maxLength={200}
          onChange={(event) => setReason(event.target.value)}
        />
        <Typography.Paragraph type="secondary" style={{ marginTop: 8 }}>
          {t("下架后物品关闭，相关举报关闭，并通知主人。")}
        </Typography.Paragraph>
      </Modal>
    </section>
  );
}
