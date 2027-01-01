import { JSON_HEADERS, verifyAccessByApiKey } from '../../../server-lib/admin-auth.js'

// GET /api/admin/session
// 根据 Cloudflare Pages 后台环境变量 ADMIN_TG_IDS / PRIVILEGED_TG_IDS 判断当前登录用户角色，
// 并返回其对应可见的能力状态（绝不向前端暴露任何 Secret，也不向特权用户暴露纯管理员配置）。
export async function onRequestGet(context) {
  const { request, env } = context
  const auth = await verifyAccessByApiKey(request, env, { allowPrivileged: true })

  if (auth.ok && auth.role === 'admin') {
    return new Response(
      JSON.stringify({
        role: 'admin',
        roleTier: auth.isRootTgAdmin ? 'root_admin' : 'admin',
        isAdmin: true,
        isRootTgAdmin: Boolean(auth.isRootTgAdmin),
        isPrivileged: false,
        isNodeOwner: false,
        canViewStats: true,
        canViewNodes: true,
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

  if (auth.ok && (auth.role === 'privileged' || auth.role === 'node_owner')) {
    return new Response(
      JSON.stringify({
        role: auth.role,
        roleTier: auth.role,
        isAdmin: false,
        isRootTgAdmin: false,
        isPrivileged: true,
        isNodeOwner: auth.role === 'node_owner',
        canViewStats: true,
        canViewNodes: true,
        hasAdminToken: Boolean(String(env?.ADMIN_TOKEN || '').trim()),
        hasNodePrivateKey: false,
        hasMailSender: false,
        webmailUrl: '',
        telegramId: auth.tgId || null,
      }),
      { status: 200, headers: JSON_HEADERS }
    )
  }

  return new Response(
    JSON.stringify({
      role: auth.role || 'user',
      isAdmin: false,
      isPrivileged: false,
      canViewStats: false,
      canViewNodes: false,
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
