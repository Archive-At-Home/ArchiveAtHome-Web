// Go-compatible Ed25519 NodeID signer using standard Web Crypto API.
// Compatible with:
//   - Go 64-byte ed25519.PrivateKey (seed || pubkey), Base64 encoded
//   - Raw 32-byte Ed25519 seed, Base64 encoded
//   - Standard 48-byte PKCS#8 Ed25519 private key, Base64 or PEM encoded

const PKCS8_ED25519_PREFIX = new Uint8Array([
  0x30, 0x2e, 0x02, 0x01, 0x00, 0x30, 0x05, 0x06,
  0x03, 0x2b, 0x65, 0x70, 0x04, 0x22, 0x04, 0x20,
])

function base64ToBytes(b64) {
  const cleaned = String(b64 || '')
    .replace(/-----BEGIN [^-]+-----/g, '')
    .replace(/-----END [^-]+-----/g, '')
    .replace(/\s+/g, '')
  const bin = atob(cleaned)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i)
  }
  return out
}

function bytesToBase64(bytes) {
  let bin = ''
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i])
  }
  return btoa(bin)
}

function toPkcs8Ed25519(rawKeyBytes) {
  // Already PKCS#8 (48 bytes starting with 0x30 0x2e)
  if (rawKeyBytes.length === 48 && rawKeyBytes[0] === 0x30 && rawKeyBytes[1] === 0x2e) {
    return rawKeyBytes
  }
  // Go ed25519.PrivateKey (64 bytes: 32-byte seed + 32-byte pubkey) or raw 32-byte seed
  if (rawKeyBytes.length === 64 || rawKeyBytes.length === 32) {
    const seed = rawKeyBytes.slice(0, 32)
    const pkcs8 = new Uint8Array(PKCS8_ED25519_PREFIX.length + 32)
    pkcs8.set(PKCS8_ED25519_PREFIX, 0)
    pkcs8.set(seed, PKCS8_ED25519_PREFIX.length)
    return pkcs8
  }
  throw new Error(
    `无效的 ED25519 私钥长度（收到 ${rawKeyBytes.length} 字节，支持 Go 64 字节私钥、32 字节种子或 48 字节 PKCS#8 Base64）`
  )
}

const VALID_NODE_ID_RE = /^[a-zA-Z0-9._-]{1,64}$/

export async function signNodeId(privateKeyBase64, nodeId) {
  const cleanNodeId = String(nodeId || '').trim()
  if (!cleanNodeId) {
    throw new Error('Node ID 不能为空')
  }
  if (!VALID_NODE_ID_RE.test(cleanNodeId)) {
    throw new Error('Node ID 仅允许 1-64 位英文字母、数字、点(.)、下划线(_)和短横线(-)，不支持空格、冒号或 Emoji')
  }

  const rawBytes = base64ToBytes(privateKeyBase64)
  const pkcs8 = toPkcs8Ed25519(rawBytes)

  const key = await crypto.subtle.importKey(
    'pkcs8',
    pkcs8,
    { name: 'Ed25519' },
    false,
    ['sign']
  )

  const data = new TextEncoder().encode(cleanNodeId)
  const sigBuf = await crypto.subtle.sign('Ed25519', key, data)
  const signature = bytesToBase64(new Uint8Array(sigBuf))

  return {
    node_id: cleanNodeId,
    signature,
    auth_token: `${cleanNodeId}:${signature}`,
    config_yaml: [
      'node:',
      `  id: "${cleanNodeId}"`,
      `  signature: "${signature}"`,
    ].join('\n'),
  }
}
