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

1. 注册账号并获取 API Key。
2. 使用 API 发起解析请求。
3. 根据返回结果处理归档链接。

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

- [Server 文档](/docs/api/server)：API 文档与接入说明。
- [Node 文档](/docs/guide/node)：节点部署、配置与故障排查。

## 鸣谢

本项目的开发得到了以下工具的帮助：

- [Claude](https://claude.ai) - Anthropic 开发的 AI 助手，协助架构设计和代码实现
- [GitHub Copilot](https://github.com/features/copilot) - AI 代码补全工具，提升开发效率
