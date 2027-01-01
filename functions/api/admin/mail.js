import { JSON_HEADERS, verifyAdminByApiKey } from '../../../server-lib/admin-auth.js'

// GET /api/admin/mail -> 返回邮件收发配置状态（Webmail 入口 + Resend 发信是否已配置）
export async function onRequestGet(context) {
  const { request, env } = context

  const auth = await verifyAdminByApiKey(request, env)
  if (!auth.ok) {
    return new Response(JSON.stringify({ error: auth.error }), {
      status: auth.status,
      headers: JSON_HEADERS,
    })
  }

  const webmailUrl = String(env?.ADMIN_WEBMAIL_URL || '').trim()
  const mailFrom = String(env?.MAIL_FROM || '').trim()
  const sendEnabled = Boolean(String(env?.RESEND_API_KEY || '').trim() && mailFrom)

  return new Response(
    JSON.stringify({
      webmail_url: webmailUrl,
      mail_from: mailFrom,
      send_enabled: sendEnabled,
    }),
    { status: 200, headers: JSON_HEADERS }
  )
}

// POST /api/admin/mail -> 通过 Resend API 发送官方域名邮件（免费 3,000 封/月）
export async function onRequestPost(context) {
  const { request, env } = context

  const auth = await verifyAdminByApiKey(request, env)
  if (!auth.ok) {
    return new Response(JSON.stringify({ error: auth.error }), {
      status: auth.status,
      headers: JSON_HEADERS,
    })
  }

  const resendKey = String(env?.RESEND_API_KEY || '').trim()
  const mailFrom = String(env?.MAIL_FROM || '').trim()
  if (!resendKey || !mailFrom) {
    return new Response(
      JSON.stringify({
        code: 'MAIL_NOT_CONFIGURED',
        error: '尚未在 Cloudflare Pages 环境变量中配置 RESEND_API_KEY 与 MAIL_FROM',
      }),
      { status: 503, headers: JSON_HEADERS }
    )
  }

  let body = {}
  try {
    body = await request.json()
  } catch {
    return new Response(JSON.stringify({ error: '无效的 JSON 请求体' }), {
      status: 400,
      headers: JSON_HEADERS,
    })
  }

  const to = String(body?.to || '').trim()
  const subject = String(body?.subject || '').trim()
  const text = String(body?.text || '').trim()
  const replyTo = String(body?.reply_to || '').trim()

  if (!to || !subject || !text) {
    return new Response(JSON.stringify({ error: '收件人、主题和正文均不能为空' }), {
      status: 400,
      headers: JSON_HEADERS,
    })
  }

  const recipients = to
    .split(/[\s,;]+/)
    .map((s) => s.trim())
    .filter(Boolean)

  try {
    const payload = {
      from: mailFrom,
      to: recipients,
      subject,
      text,
      ...(replyTo ? { reply_to: replyTo } : {}),
    }

    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    })

    const data = await res.json().catch(() => ({}))
    if (!res.ok) {
      return new Response(
        JSON.stringify({ error: data?.message || data?.error || `发信失败 (HTTP ${res.status})` }),
        { status: res.status, headers: JSON_HEADERS }
      )
    }

    return new Response(
      JSON.stringify({
        ok: true,
        id: data?.id || null,
        to: recipients,
      }),
      { status: 200, headers: JSON_HEADERS }
    )
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err?.message || '连接发信服务失败' }),
      { status: 502, headers: JSON_HEADERS }
    )
  }
}
