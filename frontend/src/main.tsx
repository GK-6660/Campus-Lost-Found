import "@ant-design/v5-patch-for-react-19";
import "antd/dist/reset.css";
import "./styles.css";

import { ConfigProvider } from "antd";
import enUS from "antd/locale/en_US";
import zhCN from "antd/locale/zh_CN";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import App from "./App";
import { LanguageProvider, useLanguage } from "./i18n";
import { appTheme } from "./theme";

const container = document.getElementById("root");
if (container === null) {
  throw new Error("Application root element was not found.");
}

function Root() {
  const { language } = useLanguage();
  return (
    <ConfigProvider locale={language === "zh" ? zhCN : enUS} theme={appTheme}>
      <App />
    </ConfigProvider>
  );
}

createRoot(container).render(
  <StrictMode>
    <LanguageProvider>
      <Root />
    </LanguageProvider>
  </StrictMode>,
);
