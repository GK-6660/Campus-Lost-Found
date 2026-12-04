import {
  Alert,
  Badge,
  Button,
  Card,
  Drawer,
  Dropdown,
  Empty,
  List,
  Popover,
  Segmented,
  Skeleton,
  Space,
  Tag,
  Tooltip,
} from "antd";
import {
  BellOutlined,
  CalendarOutlined,
  DownOutlined,
  EnvironmentOutlined,
  InboxOutlined,
  LogoutOutlined,
  PlusOutlined,
} from "@ant-design/icons";
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";

import { loadMe, logout } from "./api/auth";
import { ApiError } from "./api/client";
import { deleteItem, listItems } from "./api/items";
import {
  loadNotifications,
  markNotificationRead,
  type Notification,
  type NotificationFeed,
} from "./api/notifications";
import type { Item, User } from "./api/types";
import EmptyBoxArt from "./components/EmptyBoxArt";
import Logo from "./components/Logo";
import { useIsMobile } from "./hooks";
import { describeError, LanguageSwitch, translate, useLanguage } from "./i18n";
import { categoryLabels, itemPlaceText, statusLabels, typeLabels } from "./labels";
import LoginPage from "./pages/LoginPage";

const AdminPage = lazy(() => import("./pages/AdminPage"));
const FoundFormPage = lazy(() => import("./pages/FoundFormPage"));
const LostFormPage = lazy(() => import("./pages/LostFormPage"));
const MatchesPage = lazy(() => import("./pages/MatchesPage"));

type AppState =
  | { kind: "loading" }
  | { kind: "signed-out" }
  | { kind: "signed-in"; user: User }
  | { kind: "error"; error: unknown };

type Screen =
  | { kind: "home" }
  | { kind: "lost"; item: Item | null }
  | { kind: "found"; item: Item | null }
  | { kind: "matches"; item: Item }
  | { kind: "admin" };

type ItemFilter = "all" | "lost" | "found";

const english: Record<string, string> = {
  校园失物招领: "Campus Lost & Found",
  帮东西找到回家的路: "Help lost things find their way home",
  我的物品: "My items",
  登记失物: "Report lost",
  登记拾获: "Report found",
  管理: "Admin",
  通知: "Notifications",
  站内通知: "Notifications",
  没有通知: "No notifications yet",
  退出登录: "Sign out",
  回到我的物品: "Back to my items",
  主导航: "Main navigation",
  用户菜单: "Account menu",
  "丢了东西，或捡到东西，从这里开始。":
    "Lost something, or found something? Start here.",
  "登记一条失物": "Report a lost item",
  "登记一条拾获": "Report a found item",
  "条进行中": "open",
  "条已找回": "returned",
  全部: "All",
  失物: "Lost",
  拾获: "Found",
  "还没有登记": "Nothing here yet",
  "这个筛选下还没有记录。": "No items in this filter yet.",
  "显示全部": "Show all",
  打开: "Open",
  删除: "Delete",
  "删除这条登记？删除后不能恢复。": "Delete this post? This cannot be undone.",
  候选: "Matches",
  未填类别: "No category yet",
  未填日期: "No date yet",
  正在加载: "Loading",
  "发现新的候选物品": "New possible match",
  "候选物品已找回": "A match was returned",
  "物品已下架": "An item was taken down",
  新候选: "New match",
  已找回通知: "Returned",
  已下架: "Taken down",
};

const noticeTitles: Record<string, string> = {
  发现新的候选物品: "New possible match",
  候选物品已找回: "A match was returned",
  物品已下架: "An item was taken down",
};

function noticeBody(notice: Notification, language: "zh" | "en"): string {
  if (language === "zh") return notice.body;
  switch (notice.type) {
    case "new_match":
      return "A new possible match was found. Open the item's matches to review it. The item may no longer be there.";
    case "found_returned":
      return "A found item you matched was marked as returned. It may no longer be there.";
    case "item_taken_down":
      return "An item was taken down by an administrator.";
    default:
      return notice.body;
  }
}

function noticeTag(notice: Notification, language: "zh" | "en"): { color: string; text: string } {
  if (notice.type === "new_match") {
    return { color: "volcano", text: translate("新候选", language, english) };
  }
  if (notice.type === "found_returned") {
    return { color: "green", text: translate("已找回通知", language, english) };
  }
  return { color: "default", text: translate("已下架", language, english) };
}

function NotificationBell() {
  const { language } = useLanguage();
  const t = (text: string) => translate(text, language, english);
  const isMobile = useIsMobile();
  const [open, setOpen] = useState(false);
  const [feed, setFeed] = useState<NotificationFeed | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setFeed(await loadNotifications());
      setError(null);
    } catch (caught) {
      setError(describeError(caught, language));
    }
  }, [language]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function openNotice(notice: Notification) {
    if (notice.read) return;
    try {
      await markNotificationRead(notice.id);
      await refresh();
    } catch (caught) {
      setError(describeError(caught, language));
    }
  }

  const content = (
    <div
      style={{
        width: isMobile ? "100%" : 380,
        maxWidth: isMobile ? "100%" : "80vw",
        maxHeight: isMobile ? "none" : 420,
        overflowY: isMobile ? "visible" : "auto",
      }}
    >
      {error && <Alert type="error" showIcon message={error} style={{ marginBottom: 8 }} />}
      {!feed || feed.items.length === 0 ? (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description={t("没有通知")}
          style={{ margin: "12px 0" }}
        />
      ) : (
        <List
          className="clf-notice-list"
          dataSource={feed.items}
          renderItem={(notice) => {
            const tag = noticeTag(notice, language);
            return (
              <List.Item>
                <button
                  type="button"
                  className="clf-notice-button"
                  onClick={() => void openNotice(notice)}
                >
                  <span className="clf-notice-title">
                    {!notice.read && <span className="clf-notice-dot" aria-hidden="true" />}
                    {translate(notice.title, language, noticeTitles)}
                    <Tag color={tag.color} style={{ marginInlineEnd: 0 }}>
                      {tag.text}
                    </Tag>
                  </span>
                  <span className="clf-notice-body">{noticeBody(notice, language)}</span>
                </button>
              </List.Item>
            );
          }}
        />
      )}
    </div>
  );

  if (isMobile) {
    return (
      <>
        <Tooltip title={t("通知")}>
          <Badge count={feed?.unread_count ?? 0} size="small">
            <Button
              type="text"
              shape="circle"
              icon={<BellOutlined />}
              aria-label={t("通知")}
              style={{ background: "rgba(255, 253, 249, 0.78)" }}
              onClick={() => {
                setOpen(true);
                void refresh();
              }}
            />
          </Badge>
        </Tooltip>
        <Drawer
          title={t("站内通知")}
          placement="bottom"
          height="70vh"
          open={open}
          onClose={() => setOpen(false)}
          styles={{ body: { paddingTop: 8, paddingBottom: 16 } }}
        >
          {content}
        </Drawer>
      </>
    );
  }

  return (
    <Popover
      trigger="click"
      placement="bottomRight"
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) void refresh();
      }}
      title={t("站内通知")}
      content={content}
    >
      <Tooltip title={t("通知")}>
        <Badge count={feed?.unread_count ?? 0} size="small">
          <Button
            type="text"
            shape="circle"
            icon={<BellOutlined />}
            aria-label={t("通知")}
            style={{ background: "rgba(255, 253, 249, 0.78)" }}
          />
        </Badge>
      </Tooltip>
    </Popover>
  );
}

function statusColor(status: Item["status"]): string {
  if (status === "open") return "processing";
  if (status === "returned") return "success";
  return "default";
}

function SignedIn({
  user,
  onLogout,
  onLoginRequired,
}: {
  user: User;
  onLogout: () => void;
  onLoginRequired: () => void;
}) {
  const { language } = useLanguage();
  const t = (text: string) => translate(text, language, english);
  const [screen, setScreen] = useState<Screen>({ kind: "home" });
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [filter, setFilter] = useState<ItemFilter>("all");

  const refreshItems = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setItems(await listItems());
    } catch (caught) {
      if (caught instanceof ApiError && caught.code === "unauthenticated") {
        onLoginRequired();
        return;
      }
      setError(describeError(caught, language));
    } finally {
      setLoading(false);
    }
  }, [language, onLoginRequired]);

  useEffect(() => {
    if (screen.kind === "home") void refreshItems();
  }, [screen.kind, refreshItems]);

  async function signOut() {
    setLeaving(true);
    try {
      await logout();
      onLogout();
    } catch (caught) {
      setError(describeError(caught, language));
      setLeaving(false);
    }
  }

  function goHome() {
    setScreen({ kind: "home" });
  }

  function openItem(item: Item) {
    setScreen(item.type === "lost" ? { kind: "lost", item } : { kind: "found", item });
  }

  async function removeItem(item: Item) {
    const message = t("删除这条登记？删除后不能恢复。");
    if (!window.confirm(message)) return;
    try {
      await deleteItem(item.id);
      await refreshItems();
    } catch (caught) {
      setError(describeError(caught, language));
    }
  }

  const visibleItems = useMemo(
    () => (filter === "all" ? items : items.filter((item) => item.type === filter)),
    [filter, items],
  );
  const openCount = items.filter((item) => item.status === "open").length;
  const returnedCount = items.filter((item) => item.status === "returned").length;
  const greeting = language === "zh" ? `你好，${user.nickname}` : `Hi, ${user.nickname}`;
  const heroNote =
    items.length === 0
      ? null
      : language === "zh"
        ? `${openCount} 条进行中 · ${returnedCount} 条已找回`
        : `${openCount} open · ${returnedCount} returned`;

  const userMenu = {
    items: [{ key: "logout", icon: <LogoutOutlined />, label: t("退出登录") }],
    onClick: ({ key }: { key: string }) => {
      if (key === "logout" && !leaving) void signOut();
    },
  };

  return (
    <div className="clf-page">
      <header className="clf-header clf-shell">
        <div className="clf-header-inner">
          <button type="button" className="clf-brand" onClick={goHome} aria-label={t("回到我的物品")}>
            <Logo />
            <span className="clf-brand-text">
              <span className="clf-brand-title">{t("校园失物招领")}</span>
              <span className="clf-brand-sub">{t("帮东西找到回家的路")}</span>
            </span>
          </button>

          <nav className="clf-nav" aria-label={t("主导航")}>
            <button
              type="button"
              className={`clf-nav-link${
                screen.kind === "home" || screen.kind === "matches" ? " clf-nav-link--active" : ""
              }`}
              onClick={goHome}
            >
              {t("我的物品")}
            </button>
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={() => setScreen({ kind: "lost", item: null })}
            >
              {t("登记失物")}
            </Button>
            <Button
              icon={<InboxOutlined />}
              onClick={() => setScreen({ kind: "found", item: null })}
            >
              {t("登记拾获")}
            </Button>
            {user.role === "admin" && (
              <button
                type="button"
                className={`clf-nav-link${screen.kind === "admin" ? " clf-nav-link--active" : ""}`}
                onClick={() => setScreen({ kind: "admin" })}
              >
                {t("管理")}
              </button>
            )}
          </nav>

          <div className="clf-header-actions">
            <LanguageSwitch />
            <NotificationBell />
            <Dropdown menu={userMenu} placement="bottomRight" trigger={["click"]}>
              <button type="button" className="clf-user" aria-label={t("用户菜单")}>
                <span className="clf-avatar" aria-hidden="true">
                  {user.nickname.slice(0, 1) || "?"}
                </span>
                <span className="clf-user-meta">
                  <strong>{user.nickname}</strong>
                  <small>{user.student_no}</small>
                </span>
                <DownOutlined style={{ fontSize: 10, color: "var(--clf-muted)" }} />
              </button>
            </Dropdown>
          </div>
        </div>
      </header>

      <main className="clf-shell">
        {error && (
          <Alert
            type="error"
            showIcon
            message={error}
            closable
            onClose={() => setError(null)}
            style={{ marginBottom: 16 }}
          />
        )}

        {screen.kind === "home" && (
          <>
            <section className="clf-hero">
              <div className="clf-hero-copy">
                <h1 className="clf-hero-title">{greeting}</h1>
                <p className="clf-hero-lead">{t("丢了东西，或捡到东西，从这里开始。")}</p>
                {heroNote && <p className="clf-hero-note">{heroNote}</p>}
                <div className="clf-hero-actions">
                  <Button
                    size="large"
                    type="primary"
                    icon={<PlusOutlined />}
                    onClick={() => setScreen({ kind: "lost", item: null })}
                  >
                    {t("登记一条失物")}
                  </Button>
                  <Button
                    size="large"
                    icon={<InboxOutlined />}
                    onClick={() => setScreen({ kind: "found", item: null })}
                  >
                    {t("登记一条拾获")}
                  </Button>
                </div>
              </div>
              {items.length > 0 && (
                <div className="clf-hero-art" aria-hidden="true">
                  <EmptyBoxArt size={210} />
                </div>
              )}
            </section>

            <div className="clf-list-header">
              <h2 className="clf-list-title">{t("我的物品")}</h2>
              {items.length > 0 && (
                <Segmented
                  value={filter}
                  onChange={(value) => setFilter(value as ItemFilter)}
                  options={[
                    { label: t("全部"), value: "all" },
                    { label: t("失物"), value: "lost" },
                    { label: t("拾获"), value: "found" },
                  ]}
                />
              )}
            </div>

            {loading ? (
              <div className="clf-item-grid" aria-busy="true" aria-label={t("正在加载")}>
                {[0, 1, 2].map((key) => (
                  <Card key={key} className="clf-item-card">
                    <Skeleton active paragraph={{ rows: 3 }} />
                  </Card>
                ))}
              </div>
            ) : items.length === 0 ? (
              <div className="clf-empty">
                <EmptyBoxArt />
                <h3 className="clf-empty-title">{t("还没有登记")}</h3>
                <Space wrap style={{ justifyContent: "center", marginTop: 18 }}>
                  <Button
                    type="primary"
                    icon={<PlusOutlined />}
                    onClick={() => setScreen({ kind: "lost", item: null })}
                  >
                    {t("登记一条失物")}
                  </Button>
                  <Button
                    icon={<InboxOutlined />}
                    onClick={() => setScreen({ kind: "found", item: null })}
                  >
                    {t("登记一条拾获")}
                  </Button>
                </Space>
              </div>
            ) : visibleItems.length === 0 ? (
              <div className="clf-empty">
                <EmptyBoxArt size={140} />
                <h3 className="clf-empty-title">{t("这个筛选下还没有记录。")}</h3>
                <Button onClick={() => setFilter("all")}>{t("显示全部")}</Button>
              </div>
            ) : (
              <div className="clf-item-grid">
                {visibleItems.map((item) => {
                  const place = itemPlaceText(item, language);
                  return (
                    <Card key={item.id} className="clf-item-card" styles={{ body: { padding: 20 } }}>
                      <div className="clf-item-top">
                        <Tag color={item.type === "lost" ? "volcano" : "green"}>
                          {typeLabels[language][item.type]}
                        </Tag>
                        <Tag color={statusColor(item.status)}>
                          {statusLabels[language][item.status]}
                        </Tag>
                      </div>
                      <h3 className="clf-item-title">
                        {item.category ? categoryLabels[language][item.category] : t("未填类别")}
                      </h3>
                      {item.description && <p className="clf-item-desc">{item.description}</p>}
                      <div className="clf-item-meta">
                        <span>
                          <CalendarOutlined />
                          {item.occurred_on ?? t("未填日期")}
                        </span>
                        {place && (
                          <span>
                            <EnvironmentOutlined />
                            {place}
                          </span>
                        )}
                      </div>
                      <div className="clf-item-actions">
                        <Button onClick={() => openItem(item)}>{t("打开")}</Button>
                        {item.type === "lost" && (
                          <Button
                            type="link"
                            onClick={() => setScreen({ kind: "matches", item })}
                          >
                            {t("候选")}
                          </Button>
                        )}
                        <Button danger onClick={() => void removeItem(item)}>
                          {t("删除")}
                        </Button>
                      </div>
                    </Card>
                  );
                })}
              </div>
            )}
          </>
        )}

        <Suspense
          fallback={
            <Card className="clf-section-card" aria-busy="true">
              <Skeleton active paragraph={{ rows: 4 }} />
            </Card>
          }
        >
          {screen.kind === "lost" && (
            <LostFormPage
              key={screen.item?.id ?? "new-lost"}
              initialItem={screen.item ?? undefined}
              onLoginRequired={onLoginRequired}
              onBack={goHome}
            />
          )}
          {screen.kind === "found" && (
            <FoundFormPage
              key={screen.item?.id ?? "new-found"}
              initialItem={screen.item ?? undefined}
              onLoginRequired={onLoginRequired}
              onBack={goHome}
            />
          )}
          {screen.kind === "matches" && (
            <MatchesPage
              key={screen.item.id}
              item={screen.item}
              onLoginRequired={onLoginRequired}
              onBack={goHome}
            />
          )}
          {screen.kind === "admin" && <AdminPage />}
        </Suspense>
      </main>

    </div>
  );
}

export default function App() {
  const { language } = useLanguage();
  const [state, setState] = useState<AppState>({ kind: "loading" });

  const loadCurrentUser = useCallback(async () => {
    setState({ kind: "loading" });
    try {
      setState({ kind: "signed-in", user: await loadMe() });
    } catch (caught) {
      if (caught instanceof ApiError && caught.code === "unauthenticated") {
        setState({ kind: "signed-out" });
        return;
      }
      setState({ kind: "error", error: caught });
    }
  }, []);

  useEffect(() => {
    void loadCurrentUser();
  }, [loadCurrentUser]);

  if (state.kind === "loading") {
    return (
      <div className="clf-auth" aria-busy="true">
        <div>
          <Skeleton active paragraph={{ rows: 3 }} />
        </div>
        <Card className="clf-auth-card" loading />
      </div>
    );
  }

  if (state.kind === "signed-out") {
    return <LoginPage onLoginSuccess={(user) => setState({ kind: "signed-in", user })} />;
  }

  if (state.kind === "error") {
    return (
      <div className="clf-shell" style={{ padding: "48px 0" }}>
        <Card title={language === "zh" ? "无法打开" : "Unable to open"}>
          <Alert type="error" message={describeError(state.error, language)} showIcon />
          <Button type="primary" onClick={() => void loadCurrentUser()} style={{ marginTop: 16 }}>
            {language === "zh" ? "再试一次" : "Try again"}
          </Button>
        </Card>
      </div>
    );
  }

  return (
    <SignedIn
      user={state.user}
      onLogout={() => setState({ kind: "signed-out" })}
      onLoginRequired={() => setState({ kind: "signed-out" })}
    />
  );
}
