---
title: 节点部署
---

# 志愿节点部署（Node）

Archive-at-Home 志愿工作节点负责通过 WebSocket 接入中控平台并执行画廊归档解析，内置本地 SQLite 统计与 Web Dashboard。

## 容器镜像地址

提供以下两个官方镜像源（均支持 `linux/amd64` 与 `linux/arm64`，免登录直接拉取）：

| 镜像源 | 镜像地址 | 适用场景 |
| --- | --- | --- |
| **Docker Hub** | `1235789gzy1/archive-at-home-node:latest` | 通用 / NAS 面板搜索 `archive-at-home-node` |
| **GHCR** | `ghcr.io/archive-at-home/archive-at-home/node:latest` | GitHub 官方源（同步发布 `:0.8.0` 等语义版本） |

## 快速开始

### 1. 获取节点凭证

联系平台管理员（或发送邮件至 `support@archive-at-home.org`）获取：
- `node.id`：节点唯一 ID
- `node.signature`：ED25519 签名（Base64，节点无需持有私钥）

### 2. 准备配置文件 `config.yaml`

```yaml
server:
  url: "wss://api.archive-at-home.org/ws"

node:
  id: "node-001"
  signature: "base64-signature"

ehentai:
  cookie: "ipb_member_id=...; ipb_pass_hash=...; igneous=..."
  max_gp_cost: -1            # 每日 GP 上限：-1=不限，0=仅使用免费配额（不耗 GP）
  proxy: ""                  # 可选：仅用于访问 E-Hentai 的代理（支持 http/https/socks5/socks5h），留空直连

task:
  gp_cost_willingness: 3     # GP 消耗意愿（1-5），越高越优先分配 GP 任务

database:
  path: "/data/db.db"        # 二进制运行可改为 ./data/db.db

dashboard:
  enabled: true
  address: ":8090"

# 可选：启用节点主网页远程调参（零信任 HMAC-SHA256，仅节点主本人持有 secret）
remote_control:
  enabled: false
  secret: ""                 # 至少 8 位随机密钥，请勿泄露给任何人
```

### 3. 启动节点

#### 方式一：Docker / 爱快 / NAS（推荐）

支持三种配置方式（任选其一）：

1. **单目录挂载（爱快 / 群晖 / 飞牛最推荐）**：只需把宿主机目录映射到容器 **`/data`**。首次启动会自动生成 **`/data/config.yaml`** 模板并静默等待（不会无限报错重启），修改保存后 10 秒内自动启动！
2. **单文件 / 配置目录挂载**：宿主机文件映射到 **`/config.yaml`**（或目录映射到 **`/config`**）。
3. **纯环境变量（免配置文件）**：在容器面板直接填写 `AAH_NODE_ID`、`AAH_NODE_SIGNATURE`、`AAH_EHENTAI_COOKIE`（可选 `AAH_EHENTAI_PROXY`、`AAH_MAX_GP_COST`、`AAH_GP_WILLINGNESS`），仍建议映射 `/data` 持久化数据库。

Docker Compose 示例：

```yaml
services:
  node:
    # Docker Hub（可直接搜索 archive-at-home-node）
    image: 1235789gzy1/archive-at-home-node:latest
    # 或使用 GHCR：
    # image: ghcr.io/archive-at-home/archive-at-home/node:latest
    container_name: aah-node
    restart: unless-stopped
    volumes:
      - ./data:/data # 首次启动自动生成 /data/config.yaml，并与 db.db 同目录持久化
    ports:
      - "8090:8090"  # 可选：本地监控面板
```

启动与升级：

```bash
# 启动
docker compose up -d

# 升级到最新版本
docker compose pull && docker compose up -d
```

#### 方式二：二进制运行

从 [GitHub Releases](https://github.com/Archive-At-Home/archive-at-home/releases) 下载对应平台压缩包（Linux / Windows / macOS），解压后将 `config.yaml` 置于同目录运行：

```bash
# Linux / macOS
./archive-at-home-node

# Windows
archive-at-home-node.exe
```

## 常用配置说明

- **`ehentai.cookie`**：至少包含 `ipb_member_id` 与 `ipb_pass_hash`；非捐赠账号若无法自动获取 `igneous` 请一并填入。
- **`ehentai.max_gp_cost`**：设 `-1` 表示不限制，设 `0` 表示**仅免费模式**（只接免费配额任务，不消耗 GP）。
- **`ehentai.proxy`**：仅用于访问 E-Hentai / ExHentai 与 `gdata` 元数据，不影响与中控的 WebSocket 连接；支持 `http://`、`https://`、`socks5://`、`socks5h://`（可带 `user:pass@`），无需配置容器全局代理。
- **`task.gp_cost_willingness`**：`1`~`5`，数值越高在 GP 任务调度中优先级越高。
- **`remote_control`**：开启后可在官网 [账户中心](/account) 实时远程暂停/恢复节点、切换仅免费模式或热更新 Cookie，指令由节点本地校验 HMAC 签名，平台无法代签。
- **本地面板**：启用 `dashboard` 后访问 `http://localhost:8090` 查看连接状态、任务与 GP 统计，支持手动重连。

## 常见问题

- **连接 / 认证失败**：确认 `server.url` 为 `wss://api.archive-at-home.org/ws`，检查 `node.id` 与 `node.signature` 无多余空格或换行。
- **Cookie 失效**：重新登录 E-Hentai / ExHentai 获取最新 Cookie 并更新配置重启（或通过远程调参热更新）。
- **版本过低被拒绝**：拉取最新镜像或下载最新 Release 二进制即可。
