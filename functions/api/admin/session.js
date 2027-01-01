import { JSON_HEADERS, verifyAdminByApiKey } from '../../../server-lib/admin-auth.js'

// GET /api/admin/session
// 根据 Cloudflare Pages 后台环境变量 ADMIN_TG_IDS 判断当前登录用户是否为管理员，
// 并返回已启用的后台能力状态（绝不向前端暴露任何 Secret）。
export async function onRequestGet(context) {
  const { request, env } = context
  const auth = await verifyAdminByApiKey(request, env)

  if (auth.ok) {
    return new Response(
      JSON.stringify({
        isAdmin: true,
        hasAdminToken: Boolean(String(env?.ADMIN_TOKEN || '').trim()),
        hasNodePrivateKey: Boolean(String(env?.NODE_PRIVATE_KEY || '').trim()),
        hasMailSender: Boolean(
          String(env?.RESEND_API_KEY || '').trim() && String(env?.MAIL_FROM || '').trim()
        ),
        webmailUrl: String(env?.ADMIN_WEBMAIL_URL || '').trim(),
        telegramId: auth.tgId,
      }),
      { status: 200, headers: JSON_HEADERS }
    )
  }

  return new Response(
    JSON.stringify({
      isAdmin: false,
      hasAdminToken: false,
      hasNodePrivateKey: false,
      hasMailSender: false,
      webmailUrl: '',
      telegramId: auth.tgId || null,
      error: auth.error,
    }),
    { status: 200, headers: JSON_HEADERS }
  )
}
