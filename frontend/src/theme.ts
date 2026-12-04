/** 全站 Ant Design token。颜色、圆角、字体都在这里，页面不再各写一套。 */

import type { ThemeConfig } from "antd";

const FONT_FAMILY =
  '-apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans SC", sans-serif';

export const appTheme: ThemeConfig = {
  token: {
    colorPrimary: "#B9552C",
    colorInfo: "#B9552C",
    colorLink: "#A94824",
    colorSuccess: "#4F7A5A",
    colorWarning: "#B7791F",
    colorError: "#B23A2E",
    colorBgLayout: "#F7F3EC",
    colorBgContainer: "#FFFDF9",
    colorBgElevated: "#FFFFFF",
    colorBorder: "#E5D8C8",
    colorBorderSecondary: "#EFE6DA",
    colorText: "#2E2A26",
    colorTextSecondary: "#6B625A",
    colorTextTertiary: "#8C8177",
    colorTextQuaternary: "#A79B90",
    borderRadius: 12,
    borderRadiusLG: 16,
    borderRadiusSM: 8,
    controlHeight: 40,
    controlHeightLG: 46,
    controlHeightSM: 32,
    fontFamily: FONT_FAMILY,
    fontSize: 15,
    lineHeight: 1.6,
    boxShadow: "0 1px 2px rgba(68, 50, 35, 0.05)",
    boxShadowSecondary: "0 12px 32px rgba(68, 50, 35, 0.10)",
  },
  components: {
    Button: {
      borderRadius: 12,
      fontWeight: 500,
      primaryShadow: "none",
      defaultShadow: "none",
      dangerShadow: "none",
    },
    Card: {
      borderRadiusLG: 16,
      headerBg: "transparent",
    },
    Input: {
      activeBorderColor: "#B9552C",
      hoverBorderColor: "#C98560",
      activeShadow: "0 0 0 3px rgba(185, 85, 44, 0.12)",
    },
    Select: {
      optionSelectedBg: "#F6E4D7",
      optionActiveBg: "#F8EEE5",
    },
    Tag: {
      defaultBg: "#F4EDE3",
      defaultColor: "#6B625A",
    },
    Segmented: {
      trackBg: "#F1E8DC",
      itemSelectedBg: "#FFFFFF",
      itemSelectedColor: "#2E2A26",
    },
    Layout: {
      bodyBg: "#F7F3EC",
      headerBg: "transparent",
    },
    Modal: {
      borderRadiusLG: 16,
    },
  },
};
