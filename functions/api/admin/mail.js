import { JSON_HEADERS, verifyAdminByApiKey } from '../../../server-lib/admin-auth.js'

let mailSchemaReady = false

function getMailDb(env) {
  // 优先使用 MAIL_DB，未单独绑定时自动复用 ANALYTICS_DB（共用同一个免费 D1 数据库！）
  return env?.MAIL_DB || env?.ANALYTICS_DB || null
}

async function ensureMailSchema(db) {
  if (!db || mailSchemaReady) return
  await db.batch([
    db.prepare(`
      CREATE TABLE IF NOT EXISTS mail_messages (
        id TEXT PRIMARY KEY,
        direction TEXT NOT NULL,
        source TEXT NOT NULL,
        from_addr TEXT NOT NULL,
        to_addr TEXT NOT NULL,
        subject TEXT NOT NULL,
        body_text TEXT NOT NULL,
        body_html TEXT,
        attachments_meta TEXT,
        status TEXT NOT NULL DEFAULT 'received',
        error_message TEXT,
        resend_id TEXT,
        created_at INTEGER NOT NULL
      )
    `),
    db.prepare(`
      CREATE INDEX IF NOT EXISTS idx_mail_dir_time
      ON mail_messages (direction, created_at DESC)
    `),
  ])
  mailSchemaReady = true
}

function prepareInlineImages(html) {
  const attachments = []
  let imageIndex = 0
  const preparedHtml = String(html || '').replace(
    /src=["'](data:(image\/[^;]+);base64,([^"']+))["']/gi,
    (match, _dataUrl, contentType, content) => {
      const contentId = `inline-image-${++imageIndex}@archive-at-home.org`
      const ext = (contentType.split('/')[1] || 'png').replace(/[^a-z0-9]/gi, '') || 'png'
      attachments.push({
        filename: `image-${imageIndex}.${ext}`,
        content,
        content_type: contentType,
        content_id: contentId,
      })
      return `src="cid:${contentId}"`
    }
  )
  return { html: preparedHtml, attachments }
}

function htmlToPlainText(html) {
  return String(html || '')
    .replace(/<img\b[^>]*>/gi, '[图片]')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div)\s*>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function parseAttachmentsMeta(raw) {
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

// GET /api/admin/mail -> 获取邮件配置 + D1 收件箱与发信日志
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
  const db = getMailDb(env)

  let inbox = []
  let outbox = []

  if (db) {
    try {
      await ensureMailSchema(db)
      const [inRes, outRes] = await db.batch([
        db
          .prepare(
            `SELECT id, direction, source, from_addr, to_addr, subject, body_text, attachments_meta, status, error_message, created_at
             FROM mail_messages
             WHERE direction = 'inbound'
             ORDER BY created_at DESC
             LIMIT 40`
          ),
        db
          .prepare(
            `SELECT id, direction, source, from_addr, to_addr, subject, body_text, attachments_meta, status, error_message, resend_id, created_at
             FROM mail_messages
             WHERE direction = 'outbound'
             ORDER BY created_at DESC
             LIMIT 40`
          ),
      ])

      inbox = (inRes.results || []).map((r) => ({
        ...r,
        attachments: parseAttachmentsMeta(r.attachments_meta),
      }))
      outbox = (outRes.results || []).map((r) => ({
        ...r,
        attachments: parseAttachmentsMeta(r.attachments_meta),
      }))
    } catch (err) {
      console.error('[admin/mail] D1 query error:', err)
    }
  }

  return new Response(
    JSON.stringify({
      webmail_url: webmailUrl,
      mail_from: mailFrom,
      send_enabled: sendEnabled,
      db_enabled: Boolean(db),
      inbox,
      outbox,
    }),
    { status: 200, headers: JSON_HEADERS }
  )
}

// POST /api/admin/mail -> 通过 Resend API 发送官方域名邮件（支持纯文本或带贴图 HTML），并写入 D1 日志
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
  const rawHtml = String(body?.html || '').trim()
  const rawText = String(body?.text || '').trim()
  const replyTo = String(body?.reply_to || '').trim()

  if (!to || !subject || (!rawText && !rawHtml)) {
    return new Response(JSON.stringify({ error: '收件人、主题和正文均不能为空' }), {
      status: 400,
      headers: JSON_HEADERS,
    })
  }

  const recipients = to
    .split(/[\s,;]+/)
    .map((s) => s.trim())
    .filter(Boolean)

  let finalHtml = undefined
  let finalText = rawText
  let attachments = []

  if (rawHtml) {
    const prepared = prepareInlineImages(rawHtml)
    finalHtml = prepared.html
    attachments = prepared.attachments
    if (!finalText) {
      finalText = htmlToPlainText(finalHtml)
    }
  }

  const db = getMailDb(env)

  try {
    const payload = {
      from: mailFrom,
      to: recipients,
      subject,
      ...(finalHtml ? { html: finalHtml } : {}),
      ...(finalText ? { text: finalText } : {}),
      ...(replyTo ? { reply_to: replyTo } : {}),
      ...(attachments.length ? { attachments } : {}),
    }

    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    })

    const respText = await res.text()
    let data = {}
    try {
      data = respText ? JSON.parse(respText) : {}
    } catch {
      data = { message: respText }
    }

    const errMsg = res.ok
      ? null
      : data?.message || data?.error || `发信失败 (HTTP ${res.status})`

    if (db) {
      try {
        await ensureMailSchema(db)
        await db
          .prepare(
            `INSERT INTO mail_messages
              (id, direction, source, from_addr, to_addr, subject, body_text, body_html, attachments_meta, status, error_message, resend_id, created_at)
             VALUES (?, 'outbound', 'web', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(
            crypto.randomUUID(),
            mailFrom,
            recipients.join(', '),
            subject,
            (finalText || '').slice(0, 20000),
            finalHtml ? finalHtml.slice(0, 50000) : null,
            attachments.length
              ? JSON.stringify(
                  attachments.map((a) => ({
                    filename: a.filename,
                    mimeType: a.content_type,
                    size: Math.round((a.content.length * 3) / 4),
                  }))
                )
              : null,
            res.ok ? 'sent' : 'failed',
            errMsg,
            data?.id || null,
            Math.floor(Date.now() / 1000)
          )
          .run()
      } catch (dbErr) {
        console.error('[admin/mail] failed to log outbound mail:', dbErr)
      }
    }

    if (!res.ok) {
      return new Response(JSON.stringify({ error: errMsg }), {
        status: res.status,
        headers: JSON_HEADERS,
      })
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

// DELETE /api/admin/mail?id=<id> -> 清理单条收件或发信日志
export async function onRequestDelete(context) {
  const { request, env } = context

  const auth = await verifyAdminByApiKey(request, env)
  if (!auth.ok) {
    return new Response(JSON.stringify({ error: auth.error }), {
      status: auth.status,
      headers: JSON_HEADERS,
    })
  }

  const db = getMailDb(env)
  if (!db) {
    return new Response(JSON.stringify({ error: 'D1 database not bound' }), {
      status: 503,
      headers: JSON_HEADERS,
    })
  }

  const url = new URL(request.url)
  const id = (url.searchParams.get('id') || '').trim()
  if (!id) {
    return new Response(JSON.stringify({ error: 'Missing message id' }), {
      status: 400,
      headers: JSON_HEADERS,
    })
  }

  await ensureMailSchema(db)
  await db.prepare('DELETE FROM mail_messages WHERE id = ?').bind(id).run()
  return new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: JSON_HEADERS,
  })
}
