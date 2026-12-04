# 部署说明

这个包只包含运行时内容：后端源码、Python 依赖锁、楼栋/路径坐标、已构建的前端静态文件、Nginx 和 systemd 配置。服务器不需要 Node.js。

**重要限制：** 当前后端仍使用进程内存储。重启后用户、物品、图片、通知会全部清空；本包适合课程演示和试运行，不适合长期保存数据。需要持久化时，先按设计书第 10 节接 PostgreSQL + Alembic，再重新打包。后端只能运行一个 worker，不要加 `--workers`。

## 1. 包内容

```text
clf-deploy/
  README.md                     # 本文件
  backend/app/                  # FastAPI 源码
  backend/pyproject.toml
  backend/uv.lock
  backend/.python-version       # 3.12
  deploy/locations.json         # 楼栋和路径坐标，打分用
  deploy/nginx-clf.conf
  deploy/clf-backend.service
  deploy/env.example
  www/                          # 前端构建产物，Nginx 根目录
```

## 2. 服务器准备

以 Ubuntu 22.04/24.04 为例，安装 Nginx 和 uv：

```bash
sudo apt update
sudo apt install -y nginx curl
curl -LsSf https://astral.sh/uv/install.sh | sh
sudo mv ~/.local/bin/uv /usr/local/bin/uv 2>/dev/null || true
sudo mv ~/.local/bin/uvx /usr/local/bin/uvx 2>/dev/null || true
uv --version
```

uv 会自动安装 Python 3.12，不需要单独装 Python。

## 3. 上传并解压

把 `clf-deploy-*.tar.gz` 上传到服务器，例如：

```bash
sudo mkdir -p /opt/clf
sudo tar -xzf clf-deploy-*.tar.gz -C /opt/clf --strip-components=1
```

解压后应存在：

```text
/opt/clf/backend/app
/opt/clf/deploy/locations.json
/opt/clf/www/index.html
```

## 4. 安装后端依赖

```bash
cd /opt/clf/backend
sudo uv sync --frozen --no-dev
sudo chown -R www-data:www-data /opt/clf
```

`uv sync` 会按 `uv.lock` 建好 `/opt/clf/backend/.venv`。不要改成 `pip install`。

## 5. 配置环境变量

```bash
sudo cp /opt/clf/deploy/env.example /opt/clf/backend/.env
sudo nano /opt/clf/backend/.env
sudo chown www-data:www-data /opt/clf/backend/.env
sudo chmod 600 /opt/clf/backend/.env
```

至少改管理员密码。密钥只放在服务器 `.env`，不要提交到仓库。

```bash
# HTTPS 上线后设为 1；先用 HTTP 调试时设 0
CLF_COOKIE_SECURE=0

# 管理员种子（可选）
CLF_ADMIN_STUDENT_NO=admin
CLF_ADMIN_PASSWORD=请换成至少8位的密码
CLF_ADMIN_NICKNAME=管理员

# 图片识别（可选，OpenAI 兼容）
CLF_MODEL_BASE_URL=https://你的网关/v1
CLF_MODEL_API_KEY=...
CLF_MODEL_NAME=你的视觉模型名
```

不填 `CLF_MODEL_*` 时，识别任务返回 `no_model`，页面提示手填类别和颜色；完整闭环不受影响。

## 6. 启动后端

```bash
sudo cp /opt/clf/deploy/clf-backend.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now clf-backend
sudo systemctl status clf-backend
sudo journalctl -u clf-backend -f
```

验证后端：

```bash
curl -s http://127.0.0.1:8000/api/v1/auth/me
```

应返回未登录的 401 JSON。

## 7. 配置 Nginx

```bash
sudo cp /opt/clf/deploy/nginx-clf.conf /etc/nginx/sites-available/clf
sudo ln -sf /etc/nginx/sites-available/clf /etc/nginx/sites-enabled/clf
sudo nginx -t
sudo systemctl reload nginx
```

如果服务器只有这个站点，可以移除默认站点：

```bash
sudo rm -f /etc/nginx/sites-enabled/default
```

有域名时，把 `nginx-clf.conf` 里的 `server_name _;` 改成域名，例如：

```nginx
server_name lost.example.edu;
```

Nginx 已配置：

- `/api/` 反向代理到 `127.0.0.1:8000`；
- 前端 SPA 回退到 `index.html`；
- 上传大小上限 8MB（后端限制 5MB）；
- 静态资源长期缓存。

## 8. 开 HTTPS（生产必须）

```bash
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d lost.example.edu
```

签发成功后，把 `.env` 改成：

```bash
CLF_COOKIE_SECURE=1
```

然后重启：

```bash
sudo systemctl restart clf-backend
```

没有 HTTPS 时不要设置 `CLF_COOKIE_SECURE=1`，否则浏览器不会发送登录 Cookie。

## 9. 防火墙

```bash
sudo ufw allow 'Nginx Full'
sudo ufw allow OpenSSH
sudo ufw enable
```

后端 8000 只监听 `127.0.0.1`，不需要对外开放。

## 10. 验证

```bash
curl -I https://lost.example.edu/
curl -s https://lost.example.edu/api/v1/auth/me
```

浏览器打开站点，注册、登记失物、登记拾获、地图选楼/路径、候选、已找回、管理端举报下架各走一遍。

## 11. 更新

前端：

```bash
# 本地
cd frontend
npm ci
npm run build
# 上传 dist/ 覆盖服务器 /opt/clf/www/
```

后端：

```bash
# 上传新的 backend/ 和 deploy/locations.json
cd /opt/clf/backend
sudo uv sync --frozen --no-dev
sudo chown -R www-data:www-data /opt/clf
sudo systemctl restart clf-backend
```

改了环境变量也要 `sudo systemctl restart clf-backend`。`deploy/locations.json` 在进程启动时读取，替换后同样要重启。

## 12. 数据与限制

- 所有用户、物品、图片、通知、会话都在进程内；重启即清空。
- 只能一个 uvicorn worker；多 worker 会各自持有不同数据。
- 管理员账号来自启动时的 `CLF_ADMIN_*`，已存在的学号不会被改密码。
- 图片识别是可选外部服务；服务器需要能访问 `CLF_MODEL_BASE_URL`。
- 任何密钥都不要写进仓库、`README` 或提交记录。
