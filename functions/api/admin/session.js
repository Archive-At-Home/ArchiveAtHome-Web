import { JSON_HEADERS, verifyAdminByApiKey } from '../../../server-lib/admin-auth.js'

// GET /api/admin/session
// 根据 Cloudflare Pages 后台环境变量 ADMIN_TG_IDS 判断当前登录用户是否为管理员，
// 并告知服务端是否已配置 ADMIN_TOKEN（绝不向前端暴露 Token 本身）。
export async function onRequestGet(context) {
  const { request, env } = context
  const auth = await verifyAdminByApiKey(request, env)
  const hasAdminToken = Boolean(String(env?.ADMIN_TOKEN || '').trim())

  if (auth.ok) {
    return new Response(
      JSON.stringify({
        isAdmin: true,
        hasAdminToken,
        telegramId: auth.tgId,
      }),
      { status: 200, headers: JSON_HEADERS }
    )
  }

  return new Response(
    JSON.stringify({
      isAdmin: false,
      hasAdminToken: false,
      telegramId: auth.tgId || null,
      error: auth.error,
    }),
    { status: 200, headers: JSON_HEADERS }
  )
}
