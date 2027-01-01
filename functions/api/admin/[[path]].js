import {
  JSON_HEADERS,
  getApiBase,
  verifyAdminByApiKey,
} from '../../../server-lib/admin-auth.js'

// 仅允许转发明确的管理 API 路径，防止任意路径代理
const ALLOWED_PATH_PATTERNS = [
  /^health$/,
  /^users\/[^/]+$/,
  /^users\/[^/]+\/status$/,
  /^users\/[^/]+\/level$/,
]

export async function onRequest(context) {
  const { request, env, params } = context

  if (!['GET', 'PUT', 'POST', 'DELETE'].includes(request.method)) {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: JSON_HEADERS,
    })
  }

  const rawPath = Array.isArray(params.path) ? params.path.join('/') : String(params.path || '')
  const normalizedPath = rawPath.replace(/^\/+|\/+$/g, '')

  if (!ALLOWED_PATH_PATTERNS.some((re) => re.test(normalizedPath))) {
    return new Response(JSON.stringify({ error: 'Unsupported admin endpoint' }), {
      status: 404,
      headers: JSON_HEADERS,
    })
  }

  // 1. 校验请求者是否为 CF 环境变量 ADMIN_TG_IDS 中的管理员
  const auth = await verifyAdminByApiKey(request, env)
  if (!auth.ok) {
    return new Response(JSON.stringify({ error: auth.error }), {
      status: auth.status,
      headers: JSON_HEADERS,
    })
  }

  // 2. 使用 CF Pages 后台配置的 ADMIN_TOKEN 自动代签转发
  const adminToken = String(env?.ADMIN_TOKEN || '').trim()
  if (!adminToken) {
    return new Response(
      JSON.stringify({
        code: 'ADMIN_TOKEN_NOT_CONFIGURED',
        error: '尚未在 Cloudflare Pages 后台环境变量中配置 ADMIN_TOKEN，请配置后重新部署。',
      }),
      { status: 503, headers: JSON_HEADERS }
    )
  }

  const apiBase = getApiBase(env)
  const upstreamUrl = `${apiBase}/api/v1/admin/${normalizedPath}`

  const upstreamHeaders = {
    Authorization: `Bearer ${adminToken}`,
  }
  let bodyText
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    bodyText = await request.text()
    upstreamHeaders['Content-Type'] =
      request.headers.get('content-type') || 'application/json'
  }

  try {
    const upstreamRes = await fetch(upstreamUrl, {
      method: request.method,
      headers: upstreamHeaders,
      body: bodyText,
    })
    const respText = await upstreamRes.text()
    return new Response(respText, {
      status: upstreamRes.status,
      headers: JSON_HEADERS,
    })
  } catch {
    return new Response(
      JSON.stringify({ error: '无法连接到 Archive-At-Home 后端服务器' }),
      { status: 502, headers: JSON_HEADERS }
    )
  }
}
