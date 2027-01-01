# Archive-At-Home 官方网站与文档中心

合并重构后的 [Archive-At-Home](https://github.com/Archive-At-Home/archive-at-home) 官方一体化站点，基于 **VitePress 2 + Vue 3** 构建，原生适配 **Cloudflare Pages** 静态托管与 Pages Functions。

## 功能模块

- **首页 (`/`)**：项目介绍、核心特性与普通用户 / 开发者 / 节点贡献者快速入口
- **使用文档 (`/docs/guide/overview`、`/docs/guide/node`)**：平台概览与工作节点部署指南
- **API 文档 (`/docs/api/server`)**：与主站完全同构的原生 Vue 3 交互式接口文档，自动读取 `/openapi/server.yaml`，支持多语言代码复制与登录态自动带入 API Key 在线调试
- **工具、商店与友情链接 (`/tools`)**：HV Pocket 官网、xMomo 商店、里站 Cookie 工具入口
- **账户控制台 (`/account`)**：
  - Telegram OAuth 一键登录（自动回调获取并保存 API Key）
  - 预留邮箱登录 / 注册能力（对接 `/auth/login` 与 `/auth/register`）
  - 支持已有 API Key 快速登录与自定义后端地址
  - 个人资料、GP 余额查询、API Key 显示/复制/重置与在线归档解析器
- **管理员后台 (`/admin`) 与真实访客统计 (`/stats`)**：
  - 仅限 Cloudflare Pages 环境变量 `ADMIN_TG_IDS` 白名单内的管理员 Telegram 账号登录后可见
  - 管理员 Telegram 登录后自动通过 Cloudflare Pages Function 代理访问节点监控与用户管理，无需手输 Token
  - 访客统计自动过滤爬虫、每日匿名 SHA-256 去重（UV + PV + 趋势 + 地区 + 设备）

## 本地预览测试

双击根目录的 `start-local-preview.bat`，或在终端运行：

```bash
npm install
npm run dev
```

## 部署到 Cloudflare Pages

### 1. 构建设置
- **构建命令 (Build command)**：`npm run build`
- **构建输出目录 (Build output directory)**：`.vitepress/dist`

### 2. 环境变量（Settings → Environment variables）

| 变量名 | 类型 | 示例值 | 说明 |
|---|---|---|---|
| `ADMIN_TG_IDS` | 普通文本（无需加密） | `123456789` | 超级管理员 Telegram ID 兜底白名单（不可通过网页/Bot 删除） |
| `ADMIN_EMAILS` | 普通文本（可选，防 TG 失联） | `you@gmail.com` | 超级管理员 Google/邮箱兜底白名单，TG 异常时仍可用 Google 登录进后台 |
| `PRIVILEGED_TG_IDS` | 普通文本（可选） | `111111,222222` | 特权用户白名单（支持 TG ID / 邮箱 / 用户 ID；也可直接在后台「生态与权限」或管理 Bot 中热增删） |
| `ADMIN_TOKEN` | 加密 Secret（推荐） | `后端的管理员 Token` | 填入后，白名单管理员 TG 登录即可免密直进 `/admin` 看节点和管用户 |
| `NODE_PRIVATE_KEY` | 加密 Secret（可选） | `Go 64 字节 ED25519 私钥 Base64` | 填入后可在 `/admin` 一键服务端签发工作节点签名（未填也可浏览器离线签发） |
| `ADMIN_WEBMAIL_URL` | 普通文本（可选） | `https://mail.zoho.com` | `/admin` 邮件收发面板里的快捷收件箱链接 |
| `RESEND_API_KEY` | 加密 Secret（可选） | `re_xxxxxxxx` | Resend 发信 API Key（免费 3,000 封/月），用于 `/admin` 站内直接发信 |
| `MAIL_FROM` | 普通文本（可选） | `Archive-At-Home <admin@archive-at-home.org>` | 站内发信的发件人地址（需在 Resend 验证域名） |
| `AAH_API_BASE` | 普通文本（可选） | `https://api.archive-at-home.org` | 主站后端地址，不填默认指向官方地址 |

### 3. 免费存储绑定（Settings → Bindings，推荐 D1）
- **推荐 · Cloudflare D1（免费每天 10 万次写入）**：
  1. 在 Cloudflare 左侧 **Storage & Databases → D1 SQL Database → Create** 创建一个免费数据库。
  2. 在 Pages 项目 **Settings → Bindings → Add → D1 database**，变量名填 `ANALYTICS_DB` 并重新部署（首次访问自动建表）。
  3. **站内收件箱 / 发信日志**：`/admin` 邮件中心默认复用 `ANALYTICS_DB`（如需独立库，可额外绑定 `MAIL_DB`）。配合独立部署的 `ArchiveAtHome-MailWorker` 绑定同一个 D1 数据库，即可实现「Cloudflare Email Routing 收信 → TG 实时推送 + 官网 `/admin` 收件箱同步展示 + 贴图一键回复」。
- **兼容 · 现有 KV**：若已绑定变量名为 `CLICKS` 的 KV Namespace，系统会自动使用它并兼容历史点击数。
