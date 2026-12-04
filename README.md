# Campus-Lost-Found

Campus lost-and-found website for JC2001 CS-Group 1.

开工前按 [docs/组员操作步骤.md](docs/组员操作步骤.md) 拉取仓库并安装。工具说明见 [docs/环境安装.md](docs/环境安装.md)。每人改哪里、怎么测见 [docs/工作说明.md](docs/工作说明.md)。实现以 [docs/软件设计说明书.md](docs/软件设计说明书.md) 为准。图片识别模型接口见 [docs/模型接口.md](docs/模型接口.md)。最终说明见 [docs/最终技术报告.md](docs/最终技术报告.md)。

账号、物品、图片和通知保存在 SQLite。默认文件是 `backend/data/clf.sqlite3`，第一次启动时自动创建，可用 `CLF_DATABASE` 改位置。这个文件、`.env` 和 `.venv` 不要提交。

后端停掉之后才能改库，否则下一次写请求会用内存里的数据盖回去：

```bash
cd backend
uv run python -m app.maintain users
uv run python -m app.maintain items
uv run python -m app.maintain reset-password 学号 新密码
```

环境变量示例在 [deploy/env.example](deploy/env.example)。不填 `CLF_MODEL_*` 时，识别任务返回 `no_model`，类别和颜色手填。DeepSeek 看图时设置 `CLF_MODEL_BASE_URL=https://api.deepseek.com`、`CLF_MODEL_API_KEY` 和 `CLF_MODEL_NAME=deepseek-flash`。
