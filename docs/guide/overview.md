---
title: 平台概览
---

# Archive-at-Home

Archive-at-Home（A@H）是一个分布式 E-Hentai / ExHentai 归档链接解析平台，由中控调度层与志愿者工作节点共同驱动。

## 核心能力

- **统一入口**：支持官网在线解析、Telegram Bot、浏览器油猴脚本及第三方客户端（JHenTai、NextE 等）统一接入。
- **7 天私有缓存**：同一用户重复请求自动复用已有结果，避免重复消耗 GP。
- **无损画质与标题切换**：服务端固定解锁原档，客户端可按需免费切换原档 / 1280x 重采样与日文 / 英文标题。
- **分布式志愿节点**：支持多节点接入，按免费配额与 GP 意愿智能调度。

## 快速上手

### 普通用户

1. 前往 [账户中心](/account) 或私聊 [@ArchiveAtHome_Loginbot](https://t.me/ArchiveAtHome_Loginbot) 登录获取 API Key。
2. 账号配额档位：
   - **Google 基础档（`Lv.-1`）**：1 天容量上限（`86,400 GP`），绑定 Telegram 后自动升级为标准档。
   - **Telegram 标准档（`Lv.0`）**：7 天容量上限（`604,800 GP`），支持随时绑定 / 改绑 Google 账号。
   - **频道助推 VIP（`Lv.1` ~ `Lv.4`）**：为官方频道 [@ArchiveAtHome](https://t.me/ArchiveAtHome) 送出助推（Boost）自动按次数递增解锁 **2x / 3x / 4x / 5x** 倍率（最高 `3,024,000 GP` 上限）。
3. 通过网页在线解析器、[@ArchiveAtHome_bot](https://t.me/ArchiveAtHome_bot)、油猴脚本或第三方客户端发起解析。

### 节点贡献者

支持 **Docker（推荐）** 或 [GitHub Releases](https://github.com/Archive-At-Home/archive-at-home/releases) 二进制部署，提供双镜像源（均支持 `linux/amd64` 与 `linux/arm64`）：

- **Docker Hub**：`1235789gzy1/archive-at-home-node:latest`
- **GHCR**：`ghcr.io/archive-at-home/archive-at-home/node:latest`

详细配置与部署步骤见 [节点部署文档](/docs/guide/node)。

### 开发者接入

```bash
curl -X POST https://api.archive-at-home.org/api/v1/parse \
  -H "Authorization: Bearer sk-xxxxxxxxxxxx" \
  -H "X-Client: bot/my-app" \
  -H "Content-Type: application/json" \
  -d '{"gallery_id":"3858751","gallery_key":"d3de60e849"}'
```

## 原档 / 重采样与标题控制

节点解析时固定解锁 **原档（Original）**，返回的 H@H 归档链接格式为：

```text
https://<node>.hath.network/archive/<id>/<hash>/<key>/<flag>?start=1
```

修改末尾 2-bit `<flag>` 即可无损切换画质与压缩包文件名语言（**不额外消耗 GP**，`?start=1` 表示直接下载）：

| 结尾参数 | 归档画质 | 压缩包标题 |
| --- | --- | --- |
| `/0?start=1` | 原档（Original） | 英文 / 默认标题 |
| `/1?start=1` | 重采样（1280x） | 英文 / 默认标题 |
| `/2?start=1` | 原档（Original） | 日语标题（无则回退） |
| `/3?start=1` | 重采样（1280x） | 日语标题（无则回退） |

### 为什么不做服务端「解析档位选择」？

1. **免 Cookie 无法获取重采样报价**：经实测，在不登录、不携带 Cookie 的情况下，通过 E-Hentai 公开接口仅能获取画廊的**原档体积（`filesize`）**，无法预先获取重采样（1280x）的压缩包大小与 GP 消耗。
2. **保障节点与整体架构稳定性**：节点设计上允许仅使用表站 / 捐赠账号 Cookie 运行，无需强依赖并额外维护易失效的里站 `igneous` Cookie；若为了预检重采样报价而额外引入里站查价流程，会显著增加节点请求负担并降低整体稳定性。
3. **固定解锁原档 + 消费端改写为最优解**：原档链接可免费无损降级为重采样，而重采样无法反向升级。目前官网账户中心、`@ArchiveAtHome_bot` 与油猴脚本均已实装**用户下载偏好**，后端保持固定解析原档，由消费端按用户偏好自动改写链接参数。由于后端逻辑无需感知画质偏好，因此暂不计划在主站 API 中引入偏好同步接口。

## 文档导航

- [节点部署文档](/docs/guide/node) — 镜像拉取、配置项说明、远程调参与排查
- [Server API 文档](/docs/api/server) — 完整 OpenAPI 接口与在线调试
- [第三方 Bot 开发指南](/docs/guide/bot-dev) — 一键授权回跳流程与代码模板
- [合作伙伴与生态](/partners) — 已适配客户端、脚本与合作 Bot
