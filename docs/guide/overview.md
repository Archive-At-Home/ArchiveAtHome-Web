---
title: 平台概览
---

# Archive-at-Home

Archive-at-Home 是一个 e-hentai 归档链接解析平台。

## 平台能做什么

- **统一入口**：用户通过 API 提交请求并获取归档链接。
- **稳定响应**：重复请求会尽量复用已有结果，减少等待与重复消耗。
- **成本可见**：返回结果包含关键成本信息，便于控制使用开销。
- **协作扩展**：支持志愿节点接入，提升整体服务能力。

## 你可以如何使用

### 普通用户

1. 在 [账户控制台](/account) 使用 **Telegram（推荐）** 或 **Google** 一键登录获取 API Key。
2. 账号配额分为三档：
   - **Google 基础档 (`Lv.-1`)**：1 天令牌容量上限（`86,400`），绑定 Telegram 后自动升级为标准档。
   - **Telegram 标准档 (`Lv.0`)**：7 天令牌容量上限（`604,800`），Telegram 登录或已绑定 TG 的账号享有（以 TG 为主身份，登录后可无条件绑定/改绑 Google）。
   - **频道助推 VIP 档 (`Lv.1+`)**：5 倍恢复速率与 `3,024,000` 容量上限，为官方 Telegram 频道送出助推（Boost）即可自动解锁。
3. 通过网页在线解析器、Telegram Bot 或 API 发起解析请求并下载归档。

完整接口说明见 [Server 文档](/docs/api/server)。

### 节点贡献者

从 [Releases](https://github.com/Archive-At-Home/archive-at-home/releases) 下载对应平台的二进制，或使用 Docker：

```bash
cd node
# 先创建 config.yaml 配置文件
docker-compose up -d
```

详细配置和部署方式请参考 [节点部署文档](/docs/guide/node)。

### 开发者接入

示例请求：

```bash
# 解析归档链接（使用返回的 api_key）
curl -X POST https://api.archive-at-home.org/api/v1/parse \
  -H "Authorization: Bearer sk-xxxxxxxxxxxx" \
  -H "X-Client: bot/tg-official" \
  -H "Content-Type: application/json" \
  -d '{"gallery_id":"3858751","gallery_key":"d3de60e849"}'
```

## 服务流程

1. 用户提交解析请求。
2. 平台分发任务并执行处理。
3. 平台返回归档结果并记录关键消耗信息。

## 归档链接画质与标题控制（原档 / 重采样）

平台工作节点在解析时**固定解锁原档（Original）**：

- **原档可无损降级为重采样**：同一个已解锁的原档链接，只需修改末尾参数即可直接下载 1280x 重采样版本，**不会额外消耗 GP**。
- **重采样无法升级回原档**：若一开始只解锁重采样，将无法切换获取原档，因此平台统一解锁原档以保留最大灵活性。

返回的 H@H 归档下载链接格式如下：

```text
https://<node>.hath.network/archive/<id>/<hash>/<key>/<flag>?start=1
```

其中末尾的 `<flag>` 为 2-bit 组合开关（`?start=1` 表示直接触发 `.zip` 下载，去掉则打开确认网页）：

| 结尾参数 | 归档画质 | 压缩包文件名标题 |
| --- | --- | --- |
| `/0?start=1` | 原档（Original） | 英文 / 默认标题 |
| `/1?start=1` | 重采样（1280x） | 英文 / 默认标题 |
| `/2?start=1` | 原档（Original） | 日语标题（若无则回退默认标题） |
| `/3?start=1` | 重采样（1280x） | 日语标题（若无则回退默认标题） |

> 提示：在 [账户控制台](/account) 的在线归档解析器中，你可以保存自己的默认下载偏好，也可以在解析后随时实时切换画质与标题语言。

## 文档入口

- [第三方 Bot 开发指南](/docs/guide/bot-dev)：一键授权接入流程、框架代码与认证 Bot 计划。
- [Server 文档](/docs/api/server)：API 文档与在线调试。
- [Node 文档](/docs/guide/node)：节点部署、配置与故障排查。

## 鸣谢

本项目的开发得到了以下工具的帮助：

- [Claude](https://claude.ai) - Anthropic 开发的 AI 助手，协助架构设计和代码实现
- [GitHub Copilot](https://github.com/features/copilot) - AI 代码补全工具，提升开发效率
