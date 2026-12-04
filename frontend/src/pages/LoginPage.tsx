import { LockOutlined, SmileOutlined, UserOutlined } from "@ant-design/icons";
import { Alert, Button, Card, Form, Input } from "antd";
import { useState } from "react";

import { login, register } from "../api/auth";
import Logo from "../components/Logo";
import { describeError, LanguageSwitch, translate, useLanguage } from "../i18n";
import type { User } from "../api/types";

type AuthValues = {
  studentNo: string;
  nickname?: string;
  password: string;
};

type Props = {
  onLoginSuccess: (user: User) => void;
};

const english: Record<string, string> = {
  校园失物招领: "Campus Lost & Found",
  帮东西找到回家的路: "Help lost things find their way home",
  "丢了东西，别着急。": "Lost something? Take a breath.",
  "登记失物，系统会帮你找相似的拾获记录。":
    "Report a lost item and we will look for similar found-item records.",
  "注册后会直接登录。": "You will be signed in right away.",
  "没有账号？创建账号": "New here? Create an account",
  "已有账号？去登录": "Already have an account? Sign in",
  登录: "Sign in",
  创建账号: "Create account",
  "用学号和密码进入校园失物招领。": "Use your student number and password to continue.",
  "用学号创建一个账号，注册后会直接登录。":
    "Create an account with your student number. You will be signed in right away.",
  学号: "Student number",
  昵称: "Nickname",
  密码: "Password",
  请输入学号: "Enter your student number",
  请输入昵称: "Enter a nickname",
  请输入密码: "Enter your password",
  "密码至少 8 位": "Use at least 8 characters",
  "信息仅用于校内失物找回。": "Your details are only used for campus lost-and-found.",
};

export default function LoginPage({ onLoginSuccess }: Props) {
  const { language } = useLanguage();
  const t = (text: string) => translate(text, language, english);
  const [form] = Form.useForm<AuthValues>();
  const [mode, setMode] = useState<"sign-in" | "register">("sign-in");
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const registering = mode === "register";

  async function submit(values: AuthValues) {
    setSubmitting(true);
    setMessage(null);
    try {
      const studentNo = values.studentNo.trim();
      const user = registering
        ? await register(studentNo, (values.nickname ?? "").trim(), values.password)
        : await login(studentNo, values.password);
      onLoginSuccess(user);
    } catch (caught) {
      setMessage(describeError(caught, language));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="clf-auth">
      <div className="clf-auth-topbar">
        <LanguageSwitch />
      </div>
      <section className="clf-auth-intro">
        <div className="clf-auth-brand">
          <Logo size={50} />
          <span className="clf-brand-text">
            <span className="clf-brand-title">{t("校园失物招领")}</span>
            <span className="clf-brand-sub">{t("帮东西找到回家的路")}</span>
          </span>
        </div>
        <h1 className="clf-auth-title">{t("丢了东西，别着急。")}</h1>
        <p className="clf-auth-lead">{t("登记失物，系统会帮你找相似的拾获记录。")}</p>
      </section>

      <Card className="clf-auth-card">
        <div className="clf-auth-header">
          <h2 className="clf-auth-title-small">{registering ? t("创建账号") : t("登录")}</h2>
        </div>
        {registering && <p className="clf-auth-sub">{t("注册后会直接登录。")}</p>}

        {message && (
          <Alert type="error" showIcon message={message} style={{ marginBottom: 16 }} />
        )}

        <Form<AuthValues> form={form} layout="vertical" requiredMark={false} onFinish={(values) => void submit(values)}>
          <Form.Item
            label={t("学号")}
            name="studentNo"
            rules={[{ required: true, message: t("请输入学号") }]}
          >
            <Input autoComplete="username" prefix={<UserOutlined />} size="large" />
          </Form.Item>
          {registering && (
            <Form.Item
              label={t("昵称")}
              name="nickname"
              rules={[{ required: true, message: t("请输入昵称") }]}
            >
              <Input autoComplete="nickname" prefix={<SmileOutlined />} size="large" />
            </Form.Item>
          )}
          <Form.Item
            label={t("密码")}
            name="password"
            rules={[
              { required: true, message: t("请输入密码") },
              { min: 8, message: t("密码至少 8 位") },
            ]}
          >
            <Input.Password
              autoComplete={registering ? "new-password" : "current-password"}
              prefix={<LockOutlined />}
              size="large"
            />
          </Form.Item>
          <Button
            block
            type="primary"
            htmlType="submit"
            loading={submitting}
            size="large"
            style={{ marginTop: 4 }}
          >
            {registering ? t("创建账号") : t("登录")}
          </Button>
          <Button
            block
            type="link"
            onClick={() => {
              setMode(registering ? "sign-in" : "register");
              setMessage(null);
              form.resetFields();
            }}
          >
            {registering ? t("已有账号？去登录") : t("没有账号？创建账号")}
          </Button>
        </Form>
      </Card>
    </div>
  );
}
