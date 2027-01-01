import { JSON_HEADERS, verifyAdminByApiKey } from '../../../server-lib/admin-auth.js'
import { signNodeId } from '../../../server-lib/ed25519.js'

// POST /api/admin/sign-node
// 管理员专属：使用 Cloudflare Pages Secret `NODE_PRIVATE_KEY` 为节点 ID 生成 ED25519 签名
export async function onRequestPost(context) {
  const { request, env } = context

  const auth = await verifyAdminByApiKey(request, env)
  if (!auth.ok) {
    return new Response(JSON.stringify({ error: auth.error }), {
      status: auth.status,
      headers: JSON_HEADERS,
    })
  }

  const privateKey = String(env?.NODE_PRIVATE_KEY || '').trim()
  if (!privateKey) {
    return new Response(
      JSON.stringify({
        code: 'NODE_PRIVATE_KEY_NOT_CONFIGURED',
        error: '尚未在 Cloudflare Pages 环境变量中配置 NODE_PRIVATE_KEY（可先在下方使用浏览器本地离线签名）',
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

  try {
    const result = await signNodeId(privateKey, body?.node_id)
    return new Response(JSON.stringify(result), {
      status: 200,
      headers: JSON_HEADERS,
    })
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err?.message || '节点签名生成失败' }),
      { status: 400, headers: JSON_HEADERS }
    )
  }
}
