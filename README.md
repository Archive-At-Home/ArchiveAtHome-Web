# Archive-At-Home 官网与文档中心

[Archive-At-Home](https://archive-at-home.org) 官方一体化站点，基于 **VitePress 2 + Vue 3** 构建，部署于 **Cloudflare Pages + Pages Functions**。

## 主要模块

- **首页 (`/`) & 文档 (`/docs/*`)**：平台概览、节点部署指南、第三方 Bot 开发指南与原生交互式 OpenAPI 文档（`/docs/api/server`）。
- **账户中心 (`/account`)**：全局内嵌弹窗登录（Telegram / Google / API Key + Telegram Mini App 轻适配）、GP 余额与助推 VIP 刷新、在线归档解析（无损切换原档/重采样与标题语言）及节点主自助调参。
- **运行状态 (`/stats`)、合作伙伴 (`/partners`) & 工具箱 (`/tools`)**：公开运行指标与图表、第三方客户端/合作 Bot 展示与油猴脚本一键安装入口。
- **管理后台 (`/admin`)**：节点签发（ED25519）与 TG 绑定、登录 Bot 运维通知联动、用户/赞助/合作 Bot 管理及官方域名邮件收发。

## 本地开发

```bash
npm install
npm run dev
# 生产构建
npm run build
```

## 部署到 Cloudflare Pages

- **构建命令**：`npm run build`
- **输出目录**：`.vitepress/dist`

### 环境变量与绑定（Pages Settings）

| 名称 | 类型 | 说明 |
| --- | --- | --- |
| `ANALYTICS_DB` | D1 Binding | 共享 Cloudflare D1 数据库（访客统计、角色、节点绑定、邮件与通知日志） |
| `ACCOUNT_BOT` | Service Binding（可选） | 绑定至 `aah-account-bot`，用于超管向节点主发送登录 Bot 通知 |
| `ADMIN_TG_IDS` | Plain / Secret | 超级管理员 Telegram ID 列表（逗号分隔） |
| `ADMIN_EMAILS` | Plain Text（可选） | 超级管理员备用 Google 邮箱白名单 |
| `ADMIN_TOKEN` | Secret | 与后端一致的管理员 Bearer Token |
| `NODE_PRIVATE_KEY` | Secret（可选） | ED25519 节点签发私钥（未配也可浏览器离线签发） |
| `RESEND_API_KEY` / `MAIL_FROM` | Secret / Plain（可选） | Resend 域名发信凭证与发件地址 |
| `AAH_API_BASE` | Plain Text（可选） | 后端地址，默认 `https://api.archive-at-home.org` |
