/** 全站语言上下文。中文为源文案，英文按页面字典查表。 */

import { Segmented } from "antd";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";

import { ApiError } from "./api/client";

export type Language = "zh" | "en";

type LanguageContextValue = {
  language: Language;
  setLanguage: (language: Language) => void;
};

const LanguageContext = createContext<LanguageContextValue | null>(null);
const STORAGE_KEY = "clf_language";

function storedLanguage(): Language {
  try {
    return localStorage.getItem(STORAGE_KEY) === "en" ? "en" : "zh";
  } catch {
    return "zh";
  }
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<Language>(storedLanguage);

  const setLanguage = useCallback((next: Language) => {
    setLanguageState(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // 隐私模式下 localStorage 可能不可用，语言只保留在当前页面。
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = language === "zh" ? "zh-CN" : "en";
    document.title = language === "zh" ? "校园失物招领" : "Campus Lost & Found";
  }, [language]);

  const value = useMemo(() => ({ language, setLanguage }), [language, setLanguage]);
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage(): LanguageContextValue {
  const value = useContext(LanguageContext);
  if (value === null) {
    throw new Error("useLanguage must be used inside LanguageProvider");
  }
  return value;
}

/** 中文文案原样返回；英文查字典，查不到时退回中文。 */
export function translate(text: string, language: Language, dictionary: Record<string, string>): string {
  return language === "en" ? (dictionary[text] ?? text) : text;
}

export function LanguageSwitch() {
  const { language, setLanguage } = useLanguage();
  return (
    <Segmented
      size="small"
      value={language}
      onChange={(value) => setLanguage(value === "en" ? "en" : "zh")}
      options={[
        { label: "中文", value: "zh" },
        { label: "EN", value: "en" },
      ]}
      aria-label="界面语言 / Interface language"
    />
  );
}

const apiMessages: Record<Language, Record<string, string>> = {
  zh: {
    unauthenticated: "登录状态已失效，请重新登录。",
    student_not_registered: "学号未注册或输入有误，请检查或先注册",
    invalid_credentials: "学号或密码输入有误，请重新输入",
    account_exists: "该学号已创建过账号，请直接登录",
    forbidden: "你没有权限进行这个操作。",
    not_found: "没有找到这条记录。",
    version_conflict: "这条记录已被更新，请刷新后再试。",
    found_already_returned: "这条拾获已经被标记为已找回。",
    invalid_state: "当前状态不允许这个操作。",
    validation_error: "有些字段不符合要求，请检查后再试。",
  },
  en: {
    unauthenticated: "Your session has expired. Please sign in again.",
    student_not_registered:
      "Student ID not registered or entered incorrectly. Please check it or sign up first.",
    invalid_credentials: "Student ID or password is incorrect. Please try again.",
    account_exists: "An account with this student ID already exists. Please log in directly.",
    forbidden: "You do not have permission to do that.",
    not_found: "That record could not be found.",
    version_conflict: "This record changed. Refresh and try again.",
    found_already_returned: "This found item has already been marked as returned.",
    invalid_state: "That action is not allowed in the current state.",
    validation_error: "Some fields need attention. Please check them and try again.",
  },
};

/** 把 ApiError 翻成当前语言的提示；网络错误单独处理。 */
export function describeError(error: unknown, language: Language): string {
  if (error instanceof ApiError) {
    return apiMessages[language][error.code] ?? apiMessages[language].validation_error;
  }
  return language === "zh" ? "无法连接，请再试一次。" : "Unable to connect. Please try again.";
}
