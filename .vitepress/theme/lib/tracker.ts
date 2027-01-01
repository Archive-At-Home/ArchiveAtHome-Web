function normalizePath(raw: string): string {
  let p = (raw || '/').split('?')[0].split('#')[0]
  p = p.replace(/\/index\.html$/i, '/').replace(/\.html$/i, '')
  if (p.length > 1 && p.endsWith('/')) p = p.slice(0, -1)
  return p || '/'
}

function sendEvent(payload: { type: 'pageview' | 'click'; target: string }) {
  if (typeof window === 'undefined') return
  const body = JSON.stringify(payload)

  try {
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const blob = new Blob([body], { type: 'application/json' })
      const ok = navigator.sendBeacon('/api/track', blob)
      if (ok) return
    }
  } catch {
    // fallback to fetch
  }

  fetch('/api/track', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
    keepalive: true,
    cache: 'no-store',
  }).catch(() => {})
}

export function trackPageview(rawPath: string) {
  if (typeof window === 'undefined') return
  const path = normalizePath(rawPath)
  // 排除管理后台页面
  if (path === '/admin') return

  // 同一标签页 10 分钟内访问同一路径节流，避免无意义刷写存储额度
  const throttleKey = `aah_pv:${path}`
  try {
    const last = Number(sessionStorage.getItem(throttleKey) || 0)
    if (Date.now() - last < 10 * 60 * 1000) return
    sessionStorage.setItem(throttleKey, String(Date.now()))
  } catch {
    // ignore storage errors
  }

  sendEvent({ type: 'pageview', target: path })
}

export function trackToolClick(toolId: string) {
  if (!toolId) return
  sendEvent({ type: 'click', target: toolId })
}
