---
title: 第三方 Bot 开发指南
---

# 第三方 Bot 开发指南

Archive-At-Home 采用**「官方账号中心 + 开放解析客户端」**的解耦架构：

- **官方账号中心**（`@ArchiveAtHome_Loginbot` & 官网 `/account`）：统一负责用户注册、API Key 下发/重置、GP 余额管理与官方频道助推 VIP 核验。
- **归档解析客户端**（官方 `@ArchiveAtHome_bot` 与所有第三方开发者 Bot）：完全平级，只需对接公开 REST API，无需自建用户系统。

---

## 接入流程一览

```text
用户在你的 Bot 点「登录」
  └─▶ 跳转 https://t.me/ArchiveAtHome_Loginbot?start=auth_<你的Bot用户名>
        └─▶ 用户在 @ArchiveAtHome_Loginbot 确认授权（新用户会自动先完成一键注册）
              └─▶ 跳转回 https://t.me/<你的Bot用户名>?start=sk-xxxxxxxxxxxx
                    └─▶ 你的 Bot 收到 /start sk-xxxx → 校验 /api/v1/me → 保存绑定 → 开始解析
```

> **为什么可以直接通过 `/start` 传回？**
> 平台签发的 `API Key` 格式为 `sk-` + 48 位十六进制字符（总长 51 字符），完全在 Telegram `/start` 64 字符负载上限以内，用户全程无需手动复制粘贴。

---

## 第一步：发起一键授权（Deep Link）

在你的 Bot 登录提示中放置一个 Inline URL 按钮，链接格式固定为：

```text
https://t.me/ArchiveAtHome_Loginbot?start=auth_<你的Bot用户名>
```

注意事项：
- `<你的Bot用户名>` 不带 `@`，仅允许字母、数字与下划线，且以 `bot` 结尾（例如 `MyArchiveHelperBot`）。
- 建议同时支持手动绑定命令 `/bind sk-xxxx`（收到后立即删除用户消息以防密钥暴露），方便进阶用户直接从官网或 `@ArchiveAtHome_Loginbot` 复制 Key 绑定。

---

## 第二步：接收回调并验证 API Key

当用户点击「授权并返回」回到你的 Bot 时，Telegram 会向你的 Bot 发送一条命令消息：

```text
/start sk-xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
```

你的 Bot 需要：
1. 提取 `sk-` 开头的 `api_key`。
2. 调用 `GET https://api.archive-at-home.org/api/v1/me` 验证 Key 是否有效。
3. 将 `telegram_user_id -> api_key` 持久化到你的数据库（如 Cloudflare D1 / SQLite / PostgreSQL）。

---

## 第三步：调用解析接口与原档 / 重采样控制

请求归档解析时，请务必带上规范的 `X-Client` 请求头（格式 `<大类>/<应用标识>`，例如 `bot/my-helper`）：

```bash
curl -X POST https://api.archive-at-home.org/api/v1/parse \
  -H "Authorization: Bearer sk-xxxxxxxxxxxx" \
  -H "X-Client: bot/my-helper" \
  -H "Content-Type: application/json" \
  -d '{"gallery_id":"3858751","gallery_key":"d3de60e849","force":false}'
```

服务端固定解锁 **原档（Original）**，你可以根据用户偏好直接改写返回的 H@H 归档链接末尾参数（不额外消耗 GP）：

- `/0?start=1`：原档 · 英文 / 默认标题
- `/1?start=1`：重采样 (1280x) · 英文 / 默认标题
- `/2?start=1`：原档 · 日语标题
- `/3?start=1`：重采样 (1280x) · 日语标题

详细接口字段请查看 [Server API 文档](/docs/api/server)。

---

## 最小可运行框架示例

### 方式一：Python（`python-telegram-bot` + `httpx`）

```python
import httpx
from telegram import InlineKeyboardButton, InlineKeyboardMarkup, Update
from telegram.ext import Application, CommandHandler, ContextTypes

API_BASE = "https://api.archive-at-home.org"
X_CLIENT = "bot/my-custom-bot"  # 请替换为你的 Bot 标识
ACCOUNT_BOT = "ArchiveAtHome_Loginbot"

# 生产环境请替换为 SQLite / PostgreSQL / D1 等持久化存储
USER_TOKENS: dict[int, str] = {}


async def cmd_start(update: Update, context: ContextTypes.DEFAULT_TYPE):
    user_id = update.effective_user.id
    bot_username = context.bot.username

    # 1. 接收来自 @ArchiveAtHome_Loginbot 的一键回调 /start sk-xxxx
    if context.args and context.args[0].startswith("sk-"):
        api_key = context.args[0].strip()
        async with httpx.AsyncClient(timeout=15) as client:
            res = await client.get(
                f"{API_BASE}/api/v1/me",
                headers={"Authorization": f"Bearer {api_key}"},
            )
        if res.status_code != 200:
            await update.message.reply_text("❌ 授权 Token 无效或已过期，请重新登录。")
            return

        data = res.json()
        USER_TOKENS[user_id] = api_key
        await update.message.reply_text(
            f"✅ 绑定成功！当前可用 GP：{data.get('balance', 0)}"
        )
        return

    # 2. 未绑定时引导跳转官方账号中心一键授权
    if user_id not in USER_TOKENS:
        keyboard = InlineKeyboardMarkup([
            [
                InlineKeyboardButton(
                    f"🔑 通过 @{ACCOUNT_BOT} 一键授权",
                    url=f"https://t.me/{ACCOUNT_BOT}?start=auth_{bot_username}",
                )
            ]
        ])
        await update.message.reply_text(
            "请先完成官方账号授权：", reply_markup=keyboard
        )
        return

    await update.message.reply_text("✅ 已就绪，发送画廊链接即可解析。")


async def parse_gallery(user_id: int, gid: str, token: str) -> dict:
    api_key = USER_TOKENS[user_id]
    async with httpx.AsyncClient(timeout=45) as client:
        res = await client.post(
            f"{API_BASE}/api/v1/parse",
            headers={
                "Authorization": f"Bearer {api_key}",
                "X-Client": X_CLIENT,
            },
            json={"gallery_id": gid, "gallery_key": token, "force": False},
        )
        return res.json()
```

### 方式二：TypeScript（Cloudflare Workers Webhook 零服务器版）

```ts
const API_BASE = 'https://api.archive-at-home.org'
const X_CLIENT = 'bot/my-worker-bot'
const ACCOUNT_BOT = 'ArchiveAtHome_Loginbot'

// 1. 生成跳转官方账号中心的一键授权按钮
export function buildAuthButton(myBotUsername: string) {
  return {
    text: `🔑 通过 @${ACCOUNT_BOT} 一键授权`,
    url: `https://t.me/${ACCOUNT_BOT}?start=auth_${myBotUsername}`,
  }
}

// 2. 校验 /start sk-xxx 回调的 API Key
export async function verifyApiKey(apiKey: string) {
  const res = await fetch(`${API_BASE}/api/v1/me`, {
    headers: { Authorization: `Bearer ${apiKey}` },
  })
  if (!res.ok) throw new Error('Invalid API key')
  return await res.json()
}

// 3. 调用解析并切换原档 / 重采样 1280x
export async function requestArchive(
  apiKey: string,
  gid: string,
  token: string,
  options: { resampled?: boolean; jpTitle?: boolean } = {}
) {
  const res = await fetch(`${API_BASE}/api/v1/parse`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'X-Client': X_CLIENT,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ gallery_id: gid, gallery_key: token, force: false }),
  })
  const data = (await res.json()) as { archive_url?: string; error?: string }
  if (!data.archive_url) throw new Error(data.error || 'Parse failed')

  // 2-bit 切换：+1=重采样 1280x，+2=日语标题
  const flag = (options.resampled ? 1 : 0) + (options.jpTitle ? 2 : 0)
  return data.archive_url.replace(/\/\d+(\?.*)?$/, `/${flag}?start=1`)
}
```

也可以直接参考官方开源客户端仓库 [archive-at-home-bot](https://github.com/Archive-At-Home/archive-at-home-bot) 的完整实现。

---

## 认证第三方 Bot 计划（规划中）

为了鼓励优质社区生态、同时保护志愿节点 GP 不被滥用，平台规划推出**认证第三方 Bot（Verified Client）**机制：

### 认证后可获得的特权
- **官方信任徽章**：用户在 `@ArchiveAtHome_Loginbot` 授权时显示「官方认证客户端」标识，替代普通第三方安全警告。
- **配额与限流加成**：通过认证 Bot 专属服务端凭证（`X-Client-Key`，而非可伪造的明文 `X-Client`）发起的请求，可按评级享有更高的并发放行、单次弹性透支或令牌上限倍率加成（附每日熔断上限保护志愿节点）。
- **官网生态推荐**：收录至官网 [工具、商店与友情链接](/tools) 页面获得社区曝光。

### 开发者安全与合规要求
1. **一人一 Key**：严禁将单个用户的 `API Key` 共享给多个用户使用，或用公开 Key 代理转售服务。
2. **保护密钥隐私**：禁止在群聊消息或公开日志中打印用户的明文 `API Key`；当接口返回 `401`（用户重置了 Key）时，应自动提示用户重新授权。
3. **如实标识来源**：请固定携带符合规范的 `X-Client` 请求头，禁止冒充官方客户端标识。
4. **合理利用缓存**：除用户明确点击「强制重新解析」外，请保持 `force: false` 以复用 7 天私有缓存。

> 如希望申请官方认证客户端或对接合作，请前往 [Telegram 官方频道](https://t.me/ArchiveAtHome) 联系管理员。
