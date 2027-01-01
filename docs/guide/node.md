---
title: 节点部署
---

# 志愿节点部署（Node）

Archive-at-Home 志愿工作节点负责通过 WebSocket 接入中控平台并执行画廊归档解析，内置本地 SQLite 统计与 Web Dashboard。

## 容器镜像地址

提供以下两个官方镜像源（均支持 `linux/amd64` 与 `linux/arm64`，免登录直接拉取）：

| 镜像源 | 镜像地址 | 说明 |
| --- | --- | --- |
| **Docker Hub** | `1235789gzy1/archive-at-home-node:latest` | 通用 / 爱快 / NAS 面板可搜 `archive-at-home-node` |
| **GHCR** | `ghcr.io/archive-at-home/archive-at-home/node:latest` | GitHub 官方源（同步发布 `:0.8.2` 等语义版本） |

## 1. 获取节点凭证

联系平台管理员（或发邮件至 `support@archive-at-home.org`）获取：
- `node.id`：节点唯一 ID
- `node.signature`：ED25519 签名（Base64，节点无需持有私钥）

## 2. 三种启动方式（任选其一）

### 方式一：单目录挂载（爱快 / 群晖 / 飞牛最推荐）

只需将宿主机任意目录映射到容器 **`/data`**（如 `./data:/data`）。首次启动会自动生成 **`/data/config.yaml`** 模板并静默等待（不崩溃重启），编辑填入凭证与代理保存后 **10 秒内自动上线**，数据库 `db.db` 也在同一目录持久化。

```yaml
services:
  node:
    image: 1235789gzy1/archive-at-home-node:latest
    # 或 GHCR：ghcr.io/archive-at-home/archive-at-home/node:latest
    container_name: aah-node
    restart: unless-stopped
    volumes:
      - ./data:/data
    ports:
      - "8090:8090"  # 可选：本地监控面板
```

启动与升级：

```bash
docker compose up -d
# 升级到最新版
docker compose pull && docker compose up -d
```

> 如习惯单文件或独立配置目录挂载，容器按顺序自动查找：`/config.yaml` → `/data/config.yaml` → `/config/config.yaml` → `./data/config.yaml`（也可通过 `CONFIG_PATH` 指定）。

### 方式二：纯环境变量启动（免配置文件）

映射 `/data` 持久化数据库，直接在爱快 / NAS / Docker 环境变量中填写必填 3 项（及可选代理/策略参数）即可启动，无需编写 `config.yaml`：

```yaml
services:
  node:
    image: 1235789gzy1/archive-at-home-node:latest
    container_name: aah-node
    restart: unless-stopped
    volumes:
      - ./data:/data
    environment:
      AAH_NODE_ID: "node-001"
      AAH_NODE_SIGNATURE: "base64-signature"
      AAH_EHENTAI_COOKIE: "ipb_member_id=...; ipb_pass_hash=...; igneous=..."
      AAH_EHENTAI_PROXY: "http://192.168.1.1:7890" # 可选：仅代理 EH 请求
      AAH_MAX_GP_COST: "-1"                        # 0=仅免费模式，-1=不限
      AAH_GP_WILLINGNESS: "3"
    ports:
      - "8090:8090"
```

### 方式三：二进制运行

从 [GitHub Releases](https://github.com/Archive-At-Home/archive-at-home/releases) 下载对应平台压缩包（Linux / Windows / macOS），解压后直接运行，首次启动会在同目录自动生成 `config.yaml` 模板：

```bash
./archive-at-home-node          # Linux / macOS
archive-at-home-node.exe        # Windows
```

## 3. 配置文件模板（`config.yaml`）

```yaml
server:
  url: "wss://api.archive-at-home.org/ws"

node:
  id: "node-001"
  signature: "base64-signature"

ehentai:
  cookie: "ipb_member_id=...; ipb_pass_hash=...; igneous=..."
  max_gp_cost: -1            # 每日 GP 上限：-1=不限，0=仅免费模式（不消耗 GP）
  proxy: ""                  # 可选：仅代理 E-Hentai / ExHentai 及 gdata（支持 http/https/socks5/socks5h）

task:
  gp_cost_willingness: 3     # GP 消耗意愿（1-5），越高越优先分配 GP 任务

database:
  path: "/data/db.db"        # 二进制运行可改为 ./data/db.db

dashboard:
  enabled: true
  address: ":8090"

# 可选：节点主网页远程调参（/account -> 我的节点）
# - 留空 secret（或 require_signature: false）：绑定账户免密模式，直接信任绑定的 TG 账号
# - 填入 secret（≥8位）：零信任 HMAC 签名模式，连管理员也无法代改
remote_control:
  enabled: false
  require_signature: false
  secret: ""
  allow_cookie_update: false # 是否允许网页热更新 Cookie
```

## 4. 代理与环境变量完整对照表

> 当同时存在 `AAH_NODE_ID`、`AAH_NODE_SIGNATURE`、`AAH_EHENTAI_COOKIE` 三个环境变量时，自动启用纯环境变量模式；使用 `config.yaml` 时，若 `ehentai.proxy` 留空也会自动读取 `AAH_EHENTAI_PROXY`。

| 环境变量 | 对应 YAML 项 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `AAH_NODE_ID` | `node.id` | *必填* | 节点唯一 ID |
| `AAH_NODE_SIGNATURE` | `node.signature` | *必填* | ED25519 节点签名（Base64） |
| `AAH_EHENTAI_COOKIE` | `ehentai.cookie` | *必填* | E-Hentai / ExHentai Cookie（至少含 `ipb_member_id` 与 `ipb_pass_hash`，非捐赠号建议补 `igneous`） |
| `AAH_EHENTAI_PROXY` | `ehentai.proxy` | 空（直连） | **仅用于解析 E-Hentai / ExHentai 与 `gdata`**（不影响中控 WebSocket），支持 `http://`、`https://`、`socks5://`、`socks5h://`（可带 `user:pass@`） |
| `AAH_SERVER_URL` | `server.url` | `wss://api.archive-at-home.org/ws` | 中控 WebSocket 地址 |
| `AAH_MAX_GP_COST` | `ehentai.max_gp_cost` | `-1` | 每日 GP 上限；`-1` 不限，`0` 为**仅免费模式** |
| `AAH_GP_WILLINGNESS` | `task.gp_cost_willingness` | `3` | GP 消耗意愿（`1`~`5`） |
| `AAH_DB_PATH` | `database.path` | `/data/db.db` | SQLite 日志路径（二进制默认 `./data/db.db`） |
| `AAH_DASHBOARD_ENABLED` | `dashboard.enabled` | `true` | 是否开启本地 Web 监控面板 |
| `AAH_DASHBOARD_ADDR` | `dashboard.address` | `:8090` | 本地监控面板监听地址 |
| `AAH_REMOTE_CONTROL_ENABLED` | `remote_control.enabled` | `false` | 是否开启官网 `/account` 远程热更新 |
| `AAH_REMOTE_CONTROL_REQUIRE_SIGNATURE` | `remote_control.require_signature` | 自动（填 `secret` 则开启） | 设 `false`（或留空 `secret`）即启用**绑定账户免密模式**；设 `true` 则强制本地 HMAC 验签 |
| `AAH_REMOTE_CONTROL_SECRET` | `remote_control.secret` | 空 | 零信任签名模式下的本地密钥（至少 8 位，免密模式留空） |
| `AAH_REMOTE_CONTROL_ALLOW_COOKIE` | `remote_control.allow_cookie_update` | `false` | 是否允许网页端热更新 Cookie |
| `CONFIG_PATH` | `-config` 参数 | 自动查找 | 自定义 `config.yaml` 路径 |

## 5. 常见问题

- **为什么推荐用 `ehentai.proxy` 而不是容器全局代理？**：`ehentai.proxy` 仅接管 E-Hentai / ExHentai 与 `gdata` 请求，与中控平台的 WebSocket 连接保持直连，不污染整个容器网络，且启动日志自动对代理密码脱敏。
- **连接 / 认证失败**：确认 `server.url` 为 `wss://api.archive-at-home.org/ws`，检查 `node.id` 与 `node.signature` 无多余空格。
- **Cookie 失效**：重新登录 E-Hentai / ExHentai 获取最新 Cookie 更新配置（或通过远程调参热更新）。
- **本地面板**：启用 `dashboard` 后访问 `http://<设备IP>:8090` 查看实时连接状态、GP 统计与手动重连。
