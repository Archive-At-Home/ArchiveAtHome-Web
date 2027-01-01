<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import yaml from 'js-yaml'
import {
  AlertCircle,
  BookOpen,
  Check,
  Code2,
  Copy,
  Download,
  KeyRound,
  Loader2,
  Play,
  Server,
  ShieldCheck,
  Terminal,
} from 'lucide-vue-next'
import SiteFooter from './SiteFooter.vue'
import { useAuthStore } from '../lib/api'

interface SchemaField {
  name: string
  type: string
  required: boolean
  nullable: boolean
  description: string
  example?: any
}

interface ResponseVariant {
  label: string
  example: any
  fields: SchemaField[]
}

interface ResponseSpec {
  status: string
  description: string
  variants: ResponseVariant[]
}

interface ParamSpec {
  name: string
  in: string
  required: boolean
  type: string
  description: string
}

interface EndpointSpec {
  id: string
  method: string
  path: string
  summary: string
  description: string
  requiresAuth: boolean
  parameters: ParamSpec[]
  requestFields: SchemaField[]
  requestExample: any
  responses: ResponseSpec[]
}

const { state, isLoggedIn, initAuthFromStorage } = useAuthStore()

const loading = ref(true)
const loadError = ref('')
const specTitle = ref('Archive-at-Home Server API')
const specVersion = ref('1.0.0')
const serverUrl = ref('https://api.archive-at-home.org')
const endpoints = ref<EndpointSpec[]>([])
const activeEndpointId = ref('')

// Per-endpoint UI states
const selectedResponseStatus = reactive<Record<string, string>>({})
const selectedResponseVariant = reactive<Record<string, number>>({})
const selectedLang = reactive<Record<string, 'curl' | 'js' | 'python'>>({})
const copiedId = ref('')

// Try-it-out interactive states
const tryOpen = reactive<Record<string, boolean>>({})
const tryToken = ref('')
const tryHeaders = reactive<Record<string, Record<string, string>>>({})
const tryBody = reactive<Record<string, string>>({})
const tryLoading = reactive<Record<string, boolean>>({})
const tryResult = reactive<
  Record<string, { status: number; ok: boolean; durationMs: number; body: string; error?: string }>
>({})

const effectiveServer = computed(() => state.apiBase || serverUrl.value)

function resolveRef(root: any, obj: any): any {
  if (!obj || typeof obj !== 'object') return obj
  if (typeof obj.$ref === 'string' && obj.$ref.startsWith('#/')) {
    const parts = obj.$ref.slice(2).split('/')
    let cur = root
    for (const part of parts) {
      cur = cur?.[part]
    }
    return cur ? resolveRef(root, cur) : obj
  }
  return obj
}

function buildExample(root: any, rawSchema: any, depth = 0): any {
  if (!rawSchema || depth > 5) return null
  const schema = resolveRef(root, rawSchema)
  if (!schema) return null
  if (schema.example !== undefined) return schema.example
  if (schema.default !== undefined) return schema.default

  if (schema.type === 'object' || schema.properties) {
    const out: Record<string, any> = {}
    for (const [k, v] of Object.entries(schema.properties || {})) {
      out[k] = buildExample(root, v, depth + 1)
    }
    return out
  }
  if (schema.type === 'array') {
    return [buildExample(root, schema.items, depth + 1)]
  }
  if (schema.type === 'integer' || schema.type === 'number') return 0
  if (schema.type === 'boolean') return false
  return 'string'
}

function extractFields(root: any, rawSchema: any): SchemaField[] {
  const schema = resolveRef(root, rawSchema)
  if (!schema?.properties) return []
  const reqSet = new Set<string>(Array.isArray(schema.required) ? schema.required : [])
  return Object.entries(schema.properties).map(([name, propRaw]: [string, any]) => {
    const prop = resolveRef(root, propRaw) || {}
    let type = prop.type || (prop.properties ? 'object' : 'any')
    if (prop.format) type = `${type} (${prop.format})`
    return {
      name,
      type,
      required: reqSet.has(name),
      nullable: Boolean(prop.nullable),
      description: prop.description || '',
      example: prop.example ?? prop.default,
    }
  })
}

function getRefName(ref?: string): string {
  if (!ref) return '响应体'
  return ref.split('/').pop() || '响应体'
}

function parseOpenApi(doc: any) {
  specTitle.value = doc?.info?.title || 'Archive-at-Home Server API'
  specVersion.value = doc?.info?.version || '1.0.0'
  if (Array.isArray(doc?.servers) && doc.servers[0]?.url) {
    serverUrl.value = doc.servers[0].url
  }

  const parsed: EndpointSpec[] = []
  const paths = doc?.paths || {}

  for (const [path, methodsObj] of Object.entries<any>(paths)) {
    for (const [methodLower, op] of Object.entries<any>(methodsObj || {})) {
      if (!['get', 'post', 'put', 'delete', 'patch'].includes(methodLower.toLowerCase())) {
        continue
      }
      const method = methodLower.toUpperCase()
      const id = `${method.toLowerCase()}-${path.replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '')}`

      const parameters: ParamSpec[] = (op.parameters || []).map((pRaw: any) => {
        const p = resolveRef(doc, pRaw)
        const s = resolveRef(doc, p.schema) || {}
        return {
          name: p.name || '',
          in: p.in || 'header',
          required: Boolean(p.required),
          type: s.type || 'string',
          description: (p.description || '').trim(),
        }
      })

      let requestFields: SchemaField[] = []
      let requestExample: any = null
      const reqJsonSchema = op.requestBody?.content?.['application/json']?.schema
      if (reqJsonSchema) {
        requestFields = extractFields(doc, reqJsonSchema)
        requestExample = buildExample(doc, reqJsonSchema)
      }

      const responses: ResponseSpec[] = Object.entries<any>(op.responses || {}).map(
        ([status, respRaw]) => {
          const resp = resolveRef(doc, respRaw) || {}
          const jsonContent = resp.content?.['application/json']
          const variants: ResponseVariant[] = []

          if (jsonContent?.examples && typeof jsonContent.examples === 'object') {
            for (const [exKey, exObj] of Object.entries<any>(jsonContent.examples)) {
              variants.push({
                label: exObj?.summary || exKey,
                example: exObj?.value,
                fields: extractFields(doc, jsonContent.schema),
              })
            }
          } else if (jsonContent?.schema?.oneOf && Array.isArray(jsonContent.schema.oneOf)) {
            jsonContent.schema.oneOf.forEach((sub: any) => {
              variants.push({
                label: getRefName(sub.$ref),
                example: buildExample(doc, sub),
                fields: extractFields(doc, sub),
              })
            })
          } else if (jsonContent?.schema) {
            variants.push({
              label: getRefName(jsonContent.schema.$ref),
              example: buildExample(doc, jsonContent.schema),
              fields: extractFields(doc, jsonContent.schema),
            })
          }

          return {
            status,
            description: resp.description || '',
            variants,
          }
        }
      )

      parsed.push({
        id,
        method,
        path,
        summary: op.summary || path,
        description: (op.description || '').trim(),
        requiresAuth: Array.isArray(op.security) && op.security.length > 0,
        parameters,
        requestFields,
        requestExample,
        responses,
      })

      selectedResponseStatus[id] = responses[0]?.status || '200'
      selectedResponseVariant[id] = 0
      selectedLang[id] = 'curl'
      tryHeaders[id] = {}
      parameters.forEach((p) => {
        if (p.in === 'header') {
          tryHeaders[id][p.name] = p.name === 'X-Client' ? 'web/api-docs' : ''
        }
      })
      if (requestExample) {
        tryBody[id] = JSON.stringify(requestExample, null, 2)
      }
    }
  }

  endpoints.value = parsed
  if (parsed.length) {
    activeEndpointId.value = parsed[0].id
  }
}

function getMethodClass(method: string) {
  switch (method) {
    case 'GET':
      return 'method-get'
    case 'POST':
      return 'method-post'
    case 'PUT':
      return 'method-put'
    case 'DELETE':
      return 'method-delete'
    default:
      return 'method-post'
  }
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function formatInlineMarkdown(raw: string): string {
  const codeTokens: string[] = []
  let s = raw.replace(/`([^`]+)`/g, (_, code) => {
    const idx = codeTokens.push(`<code class="md-code">${escapeHtml(code)}</code>`) - 1
    return `\u0000CODE${idx}\u0000`
  })
  s = escapeHtml(s)
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
  s = s.replace(
    /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
    '<a href="$2" target="_blank" rel="noopener noreferrer" class="md-link">$1</a>'
  )
  s = s.replace(/\u0000CODE(\d+)\u0000/g, (_, i) => codeTokens[Number(i)] || '')
  return s
}

function renderMarkdown(md?: string): string {
  if (!md) return ''
  const lines = md.replace(/\r\n/g, '\n').trim().split('\n')
  const html: string[] = []
  let inList = false
  let paraBuf: string[] = []

  const flushPara = () => {
    if (!paraBuf.length) return
    html.push(`<p>${paraBuf.map((l) => formatInlineMarkdown(l)).join('<br />')}</p>`)
    paraBuf = []
  }

  const closeList = () => {
    if (!inList) return
    html.push('</ul>')
    inList = false
  }

  for (const rawLine of lines) {
    const line = rawLine.trim()
    if (!line) {
      flushPara()
      closeList()
      continue
    }
    const listMatch = line.match(/^[-*]\s+(.+)$/)
    if (listMatch) {
      flushPara()
      if (!inList) {
        html.push('<ul>')
        inList = true
      }
      html.push(`<li>${formatInlineMarkdown(listMatch[1])}</li>`)
    } else {
      closeList()
      paraBuf.push(line)
    }
  }
  flushPara()
  closeList()
  return html.join('')
}

function getCurrentResponse(ep: EndpointSpec): ResponseSpec | undefined {
  const status = selectedResponseStatus[ep.id]
  return ep.responses.find((r) => r.status === status) || ep.responses[0]
}

function getCurrentVariant(ep: EndpointSpec): ResponseVariant | undefined {
  const resp = getCurrentResponse(ep)
  if (!resp || !resp.variants.length) return undefined
  const idx = selectedResponseVariant[ep.id] || 0
  return resp.variants[idx] || resp.variants[0]
}

function buildSnippet(ep: EndpointSpec, lang: 'curl' | 'js' | 'python'): string {
  const url = `${effectiveServer.value}${ep.path}`
  const tokenDisplay = isLoggedIn.value && state.apiKey ? state.apiKey : 'sk-xxxxxxxxxxxx'
  const hasBody = ep.requestExample !== null
  const bodyJson = hasBody ? JSON.stringify(ep.requestExample) : ''
  const xClientHeader = ep.parameters.find((p) => p.name === 'X-Client')

  if (lang === 'curl') {
    const lines = [`curl -X ${ep.method} "${url}"`]
    if (ep.requiresAuth) lines.push(`  -H "Authorization: Bearer ${tokenDisplay}"`)
    if (xClientHeader) lines.push(`  -H "X-Client: bot/my-app"`)
    if (hasBody) {
      lines.push(`  -H "Content-Type: application/json"`)
      lines.push(`  -d '${bodyJson}'`)
    }
    return lines.join(' \\\n')
  }

  if (lang === 'js') {
    const headers: Record<string, string> = {}
    if (ep.requiresAuth) headers.Authorization = `Bearer ${tokenDisplay}`
    if (xClientHeader) headers['X-Client'] = 'web/my-app'
    if (hasBody) headers['Content-Type'] = 'application/json'

    const optsLines = [
      `  method: '${ep.method}',`,
      `  headers: ${JSON.stringify(headers, null, 4).replace(/\n/g, '\n  ')},`,
    ]
    if (hasBody) {
      optsLines.push(`  body: JSON.stringify(${JSON.stringify(ep.requestExample, null, 2).replace(/\n/g, '\n  ')}),`)
    }
    return `const res = await fetch('${url}', {\n${optsLines.join('\n')}\n});\nconst data = await res.json();\nconsole.log(data);`
  }

  const pyHeaders: Record<string, string> = {}
  if (ep.requiresAuth) pyHeaders.Authorization = `Bearer ${tokenDisplay}`
  if (xClientHeader) pyHeaders['X-Client'] = 'script/my-app'
  const pyLines = [
    `import requests`,
    ``,
    `res = requests.${ep.method.toLowerCase()}(`,
    `    "${url}",`,
    `    headers=${JSON.stringify(pyHeaders, null, 4)},`,
  ]
  if (hasBody) {
    pyLines.push(`    json=${JSON.stringify(ep.requestExample, null, 4)},`)
  }
  pyLines.push(`)`)
  pyLines.push(`print(res.status_code, res.json())`)
  return pyLines.join('\n')
}

async function copyText(id: string, text: string) {
  try {
    await navigator.clipboard.writeText(text)
    copiedId.value = id
    window.setTimeout(() => {
      if (copiedId.value === id) copiedId.value = ''
    }, 1800)
  } catch {
    // ignore
  }
}

function scrollToEndpoint(id: string) {
  activeEndpointId.value = id
  const el = document.getElementById(id)
  if (el) {
    el.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
}

async function sendTestRequest(ep: EndpointSpec) {
  tryLoading[ep.id] = true
  delete tryResult[ep.id]

  const headers: Record<string, string> = {}
  const activeKey = (tryToken.value || state.apiKey || '').trim()
  if (ep.requiresAuth && activeKey) {
    headers.Authorization = `Bearer ${activeKey}`
  }
  for (const [k, v] of Object.entries(tryHeaders[ep.id] || {})) {
    if (v.trim()) headers[k] = v.trim()
  }

  let bodyStr: string | undefined
  if (ep.requestExample !== null) {
    headers['Content-Type'] = 'application/json'
    bodyStr = tryBody[ep.id] || '{}'
  }

  const start = performance.now()
  try {
    const res = await fetch(`${effectiveServer.value}${ep.path}`, {
      method: ep.method,
      headers,
      body: bodyStr,
    })
    const durationMs = Math.round(performance.now() - start)
    const text = await res.text()
    let formatted = text
    try {
      formatted = JSON.stringify(JSON.parse(text), null, 2)
    } catch {
      // keep raw text
    }
    tryResult[ep.id] = {
      status: res.status,
      ok: res.ok,
      durationMs,
      body: formatted || '(empty response)',
    }
  } catch (err: any) {
    tryResult[ep.id] = {
      status: 0,
      ok: false,
      durationMs: Math.round(performance.now() - start),
      body: '',
      error: err?.message || '网络请求失败（请检查接口地址与网络连通性）',
    }
  } finally {
    tryLoading[ep.id] = false
  }
}

onMounted(async () => {
  initAuthFromStorage()
  try {
    const res = await fetch('/openapi/server.yaml', { cache: 'no-store' })
    if (!res.ok) throw new Error(`无法加载 OpenAPI 文件 (HTTP ${res.status})`)
    const text = await res.text()
    const doc = yaml.load(text)
    parseOpenApi(doc)
  } catch (err: any) {
    loadError.value = err?.message || '加载 API 文档失败'
  } finally {
    loading.value = false
  }
})
</script>

<template>
  <div>
    <div class="aah-container api-shell">
      <div class="api-hero">
        <div>
          <div class="hero-badges">
            <span class="aah-badge aah-badge-indigo">OpenAPI 3.1.0</span>
            <span class="aah-badge aah-badge-emerald">v{{ specVersion }}</span>
          </div>
          <h1 class="aah-page-title">{{ specTitle }}</h1>
          <p class="aah-page-desc">
            直接基于 <code>/openapi/server.yaml</code> 实时渲染的交互式接口文档。支持一键复制多语言代码，并可直接带入当前登录账户的 API Key 在线调试。
          </p>
        </div>

        <div class="hero-actions">
          <div class="server-pill">
            <Server :size="14" class="text-indigo" />
            <code class="aah-mono">{{ effectiveServer }}</code>
            <button
              type="button"
              class="mini-copy"
              title="复制接口地址"
              @click="copyText('server-url', effectiveServer)"
            >
              <Check v-if="copiedId === 'server-url'" :size="14" />
              <Copy v-else :size="14" />
            </button>
          </div>
          <a href="/openapi/server.yaml" download="server.yaml" class="aah-btn aah-btn-secondary">
            <Download :size="15" />
            <span>OpenAPI YAML</span>
          </a>
        </div>
      </div>

      <div v-if="loading" class="aah-card state-box">
        <Loader2 :size="24" class="spin text-indigo" />
        <p>正在解析 OpenAPI 规范…</p>
      </div>

      <div v-else-if="loadError" class="aah-alert aah-alert-rose">
        <AlertCircle :size="18" />
        <span>{{ loadError }}</span>
      </div>

      <div v-else class="api-layout">
        <!-- 左侧目录与认证快捷状态 -->
        <aside class="api-sidebar">
          <div class="aah-card sidebar-card">
            <div class="sidebar-section-title">
              <BookOpen :size="15" class="text-indigo" />
              <span>接口列表</span>
            </div>
            <nav class="endpoint-nav">
              <button
                v-for="ep in endpoints"
                :key="ep.id"
                type="button"
                class="endpoint-nav-item"
                :class="{ active: activeEndpointId === ep.id }"
                @click="scrollToEndpoint(ep.id)"
              >
                <span class="method-tag" :class="getMethodClass(ep.method)">{{ ep.method }}</span>
                <span class="nav-path aah-mono">{{ ep.path }}</span>
              </button>
            </nav>
          </div>

          <div class="aah-card sidebar-card auth-card">
            <div class="sidebar-section-title">
              <ShieldCheck :size="15" class="text-emerald" />
              <span>Bearer 鉴权</span>
            </div>
            <p class="auth-note">
              所有业务接口需在请求头携带 <code>Authorization: Bearer &lt;api-key&gt;</code>。
            </p>
            <div v-if="isLoggedIn" class="auth-connected">
              <span class="aah-badge aah-badge-emerald">已自动关联登录 Key</span>
              <code class="aah-mono key-preview">{{ state.apiKey.slice(0, 8) }}••••</code>
            </div>
            <a v-else href="/account" class="aah-btn aah-btn-primary auth-cta">
              <KeyRound :size="15" />
              <span>登录获取 API Key</span>
            </a>
          </div>
        </aside>

        <!-- 右侧接口详情卡片 -->
        <div class="api-content">
          <article
            v-for="ep in endpoints"
            :id="ep.id"
            :key="ep.id"
            class="aah-card endpoint-card"
          >
            <div class="endpoint-head">
              <div class="endpoint-title-row">
                <span class="method-pill" :class="getMethodClass(ep.method)">{{ ep.method }}</span>
                <code class="endpoint-path aah-mono">{{ ep.path }}</code>
                <button
                  type="button"
                  class="mini-copy"
                  title="复制完整 URL"
                  @click="copyText(`path-${ep.id}`, `${effectiveServer}${ep.path}`)"
                >
                  <Check v-if="copiedId === `path-${ep.id}`" :size="14" />
                  <Copy v-else :size="14" />
                </button>
              </div>
              <div class="endpoint-head-right">
                <span v-if="ep.requiresAuth" class="aah-badge aah-badge-indigo">
                  <KeyRound :size="12" />
                  <span>Bearer Auth</span>
                </span>
                <button
                  type="button"
                  class="aah-btn aah-btn-primary try-toggle-btn"
                  @click="tryOpen[ep.id] = !tryOpen[ep.id]"
                >
                  <Play :size="14" />
                  <span>{{ tryOpen[ep.id] ? '收起调试' : '在线调试' }}</span>
                </button>
              </div>
            </div>

            <h2 class="endpoint-summary">{{ ep.summary }}</h2>
            <div v-if="ep.description" class="endpoint-desc md-prose" v-html="renderMarkdown(ep.description)"></div>

            <!-- 在线调试面板 -->
            <div v-if="tryOpen[ep.id]" class="try-panel">
              <div class="try-panel-head">
                <span class="try-title">
                  <Terminal :size="15" class="text-emerald" />
                  <span>实时请求调试</span>
                </span>
                <span class="try-target aah-mono">{{ ep.method }} {{ effectiveServer }}{{ ep.path }}</span>
              </div>

              <div v-if="ep.requiresAuth" class="try-field">
                <label>Authorization Bearer Token（留空则自动使用当前登录账号的 API Key）</label>
                <input
                  v-model="tryToken"
                  type="password"
                  class="aah-input aah-mono"
                  :placeholder="isLoggedIn ? `已自动使用当前账号 Key (${state.apiKey.slice(0, 7)}...)` : 'sk-xxxxxxxxxxxx'"
                />
              </div>

              <div
                v-for="p in ep.parameters.filter((x) => x.in === 'header')"
                :key="p.name"
                class="try-field"
              >
                <label>Header: {{ p.name }} {{ p.required ? '(必填)' : '(可选)' }}</label>
                <input
                  v-model="tryHeaders[ep.id][p.name]"
                  type="text"
                  class="aah-input aah-mono"
                  :placeholder="p.name"
                />
              </div>

              <div v-if="ep.requestExample !== null" class="try-field">
                <label>JSON Request Body</label>
                <textarea
                  v-model="tryBody[ep.id]"
                  rows="5"
                  class="aah-input aah-mono try-textarea"
                ></textarea>
              </div>

              <div class="try-actions">
                <button
                  type="button"
                  class="aah-btn aah-btn-primary"
                  :disabled="tryLoading[ep.id]"
                  @click="sendTestRequest(ep)"
                >
                  <Loader2 v-if="tryLoading[ep.id]" :size="15" class="spin" />
                  <Play v-else :size="15" />
                  <span>发送测试请求</span>
                </button>
              </div>

              <div v-if="tryResult[ep.id]" class="try-output">
                <div class="try-output-head">
                  <span
                    class="aah-badge"
                    :class="tryResult[ep.id].ok ? 'aah-badge-emerald' : 'aah-badge-rose'"
                  >
                    HTTP {{ tryResult[ep.id].status || 'ERR' }}
                  </span>
                  <span class="aah-mono output-ms">{{ tryResult[ep.id].durationMs }} ms</span>
                </div>
                <div v-if="tryResult[ep.id].error" class="try-err">{{ tryResult[ep.id].error }}</div>
                <pre v-else class="code-block aah-mono"><code>{{ tryResult[ep.id].body }}</code></pre>
              </div>
            </div>

            <!-- 请求参数 -->
            <div v-if="ep.parameters.length" class="sub-block">
              <h3>请求参数</h3>
              <div class="schema-table">
                <div v-for="p in ep.parameters" :key="p.name" class="schema-row">
                  <div class="schema-left">
                    <code class="field-name aah-mono">{{ p.name }}</code>
                    <span class="field-meta">{{ p.in }} · {{ p.type }}</span>
                    <span v-if="p.required" class="req-tag">必填</span>
                  </div>
                  <div v-if="p.description" class="schema-desc md-prose" v-html="renderMarkdown(p.description)"></div>
                  <div v-else class="schema-desc">—</div>
                </div>
              </div>
            </div>

            <!-- 请求体 -->
            <div v-if="ep.requestFields.length" class="sub-block">
              <h3>请求体 (application/json)</h3>
              <div class="schema-table">
                <div v-for="f in ep.requestFields" :key="f.name" class="schema-row">
                  <div class="schema-left">
                    <code class="field-name aah-mono">{{ f.name }}</code>
                    <span class="field-meta">{{ f.type }}</span>
                    <span v-if="f.required" class="req-tag">必填</span>
                  </div>
                  <div class="schema-desc">
                    <div v-if="f.description" class="md-prose" v-html="renderMarkdown(f.description)"></div>
                    <span v-if="f.example !== undefined" class="example-chip aah-mono">
                      示例: {{ JSON.stringify(f.example) }}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <!-- 响应说明 -->
            <div v-if="ep.responses.length" class="sub-block">
              <div class="sub-head">
                <h3>响应示例</h3>
                <div class="tab-pills">
                  <button
                    v-for="r in ep.responses"
                    :key="r.status"
                    type="button"
                    class="tab-pill aah-mono"
                    :class="{
                      active: selectedResponseStatus[ep.id] === r.status,
                      'status-ok': r.status.startsWith('2'),
                      'status-err': !r.status.startsWith('2'),
                    }"
                    @click="selectedResponseStatus[ep.id] = r.status; selectedResponseVariant[ep.id] = 0"
                  >
                    {{ r.status }}
                  </button>
                </div>
              </div>

              <p v-if="getCurrentResponse(ep)?.description" class="resp-desc">
                {{ getCurrentResponse(ep)?.description }}
              </p>

              <div
                v-if="(getCurrentResponse(ep)?.variants.length || 0) > 1"
                class="variant-tabs"
              >
                <button
                  v-for="(v, idx) in getCurrentResponse(ep)?.variants"
                  :key="v.label"
                  type="button"
                  class="variant-btn"
                  :class="{ active: (selectedResponseVariant[ep.id] || 0) === idx }"
                  @click="selectedResponseVariant[ep.id] = idx"
                >
                  {{ v.label }}
                </button>
              </div>

              <pre
                v-if="getCurrentVariant(ep)?.example !== undefined"
                class="code-block aah-mono"
              ><code>{{ JSON.stringify(getCurrentVariant(ep)?.example, null, 2) }}</code></pre>
            </div>

            <!-- 调用代码示例 -->
            <div class="sub-block">
              <div class="sub-head">
                <h3 class="code-title">
                  <Code2 :size="15" class="text-indigo" />
                  <span>调用示例</span>
                </h3>
                <div class="code-controls">
                  <div class="tab-pills">
                    <button
                      v-for="lang in (['curl', 'js', 'python'] as const)"
                      :key="lang"
                      type="button"
                      class="tab-pill"
                      :class="{ active: selectedLang[ep.id] === lang }"
                      @click="selectedLang[ep.id] = lang"
                    >
                      {{ lang === 'curl' ? 'cURL' : lang === 'js' ? 'JavaScript' : 'Python' }}
                    </button>
                  </div>
                  <button
                    type="button"
                    class="copy-code-btn"
                    @click="copyText(`code-${ep.id}`, buildSnippet(ep, selectedLang[ep.id]))"
                  >
                    <Check v-if="copiedId === `code-${ep.id}`" :size="14" />
                    <Copy v-else :size="14" />
                    <span>{{ copiedId === `code-${ep.id}` ? '已复制' : '复制' }}</span>
                  </button>
                </div>
              </div>
              <pre class="code-block aah-mono"><code>{{ buildSnippet(ep, selectedLang[ep.id]) }}</code></pre>
            </div>
          </article>
        </div>
      </div>
    </div>

    <SiteFooter />
  </div>
</template>

<style scoped>
.api-shell {
  padding-top: 36px;
}

.api-hero {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 18px;
  margin-bottom: 30px;
}

.hero-badges {
  display: flex;
  gap: 8px;
}

.hero-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}

.server-pill {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  border-radius: 12px;
  background: rgba(15, 23, 42, 0.85);
  border: 1px solid rgba(148, 163, 184, 0.2);
  font-size: 13px;
  color: #e2e8f0;
}

.mini-copy {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border-radius: 7px;
  border: 0;
  background: rgba(30, 41, 59, 0.7);
  color: #94a3b8;
  cursor: pointer;
}

.mini-copy:hover {
  color: #ffffff;
  background: rgba(99, 102, 241, 0.28);
}

.state-box {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  padding: 64px 20px;
  color: #94a3b8;
}

.api-layout {
  display: grid;
  grid-template-columns: 264px minmax(0, 1fr);
  gap: 24px;
  align-items: start;
}

.api-sidebar {
  position: sticky;
  top: 84px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.sidebar-card {
  padding: 18px;
}

.sidebar-section-title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  font-weight: 700;
  color: #e2e8f0;
  margin-bottom: 12px;
}

.endpoint-nav {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.endpoint-nav-item {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 8px 10px;
  border-radius: 10px;
  border: 1px solid transparent;
  background: transparent;
  color: #cbd5e1;
  cursor: pointer;
  text-align: left;
  transition: all 0.16s ease;
}

.endpoint-nav-item:hover {
  background: rgba(30, 41, 59, 0.65);
  color: #ffffff;
}

.endpoint-nav-item.active {
  background: rgba(99, 102, 241, 0.16);
  border-color: rgba(129, 140, 248, 0.32);
  color: #ffffff;
}

.method-tag {
  font-size: 10px;
  font-weight: 800;
  padding: 2px 6px;
  border-radius: 6px;
  flex-shrink: 0;
  font-family: var(--vp-font-family-mono);
}

.nav-path {
  font-size: 12px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.auth-note {
  font-size: 12.5px;
  line-height: 1.6;
  color: #94a3b8;
  margin: 0 0 12px;
}

.auth-connected {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.key-preview {
  font-size: 12px;
  color: #a5b4fc;
  padding: 6px 10px;
  border-radius: 8px;
  background: rgba(2, 6, 23, 0.65);
}

.auth-cta {
  width: 100%;
  font-size: 13px;
  padding: 9px 12px;
}

.api-content {
  display: flex;
  flex-direction: column;
  gap: 22px;
  min-width: 0;
}

.endpoint-card {
  padding: 24px;
  scroll-margin-top: 88px;
}

.endpoint-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 14px;
}

.endpoint-title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}

.endpoint-head-right {
  display: flex;
  align-items: center;
  gap: 10px;
}

.method-pill {
  font-size: 12px;
  font-weight: 800;
  padding: 4px 10px;
  border-radius: 8px;
  font-family: var(--vp-font-family-mono);
}

.method-get {
  background: rgba(16, 185, 129, 0.16);
  color: #6ee7b7;
  border: 1px solid rgba(16, 185, 129, 0.3);
}

.method-post {
  background: rgba(99, 102, 241, 0.18);
  color: #a5b4fc;
  border: 1px solid rgba(129, 140, 248, 0.35);
}

.method-put {
  background: rgba(245, 158, 11, 0.16);
  color: #fcd34d;
  border: 1px solid rgba(245, 158, 11, 0.32);
}

.method-delete {
  background: rgba(244, 63, 94, 0.16);
  color: #fda4af;
  border: 1px solid rgba(244, 63, 94, 0.32);
}

.endpoint-path {
  font-size: 16px;
  font-weight: 700;
  color: #f8fafc;
  word-break: break-all;
}

.try-toggle-btn {
  padding: 7px 13px;
  font-size: 13px;
}

.endpoint-summary {
  font-size: 18px;
  font-weight: 700;
  color: #f8fafc;
  margin: 0 0 8px;
}

.endpoint-desc {
  font-size: 14px;
  color: #94a3b8;
  margin: 0 0 18px;
  line-height: 1.65;
}

.md-prose :deep(p) {
  margin: 0 0 8px;
}

.md-prose :deep(p:last-child) {
  margin-bottom: 0;
}

.md-prose :deep(ul) {
  margin: 8px 0 0;
  padding-left: 20px;
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.md-prose :deep(li) {
  color: #cbd5e1;
}

.md-prose :deep(strong) {
  color: #f8fafc;
  font-weight: 700;
}

.md-prose :deep(.md-code) {
  font-family: var(--vp-font-family-mono);
  font-size: 0.9em;
  padding: 2px 6px;
  border-radius: 6px;
  background: rgba(99, 102, 241, 0.14);
  border: 1px solid rgba(129, 140, 248, 0.24);
  color: #c7d2fe;
}

.md-prose :deep(.md-link) {
  color: #818cf8;
  text-decoration: underline;
}

/* Interactive Try Panel */
.try-panel {
  margin: 18px 0 22px;
  padding: 18px;
  border-radius: 14px;
  background: rgba(2, 6, 23, 0.72);
  border: 1px solid rgba(129, 140, 248, 0.3);
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.try-panel-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.try-title {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-size: 14px;
  font-weight: 700;
  color: #f8fafc;
}

.try-target {
  font-size: 12px;
  color: #94a3b8;
  word-break: break-all;
}

.try-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.try-field label {
  font-size: 12px;
  font-weight: 600;
  color: #cbd5e1;
}

.try-textarea {
  resize: vertical;
  line-height: 1.5;
}

.try-actions {
  display: flex;
  gap: 10px;
}

.try-output {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.try-output-head {
  display: flex;
  align-items: center;
  gap: 10px;
}

.output-ms {
  font-size: 12px;
  color: #94a3b8;
}

.try-err {
  font-size: 13px;
  color: #fda4af;
}

/* Sub-blocks */
.sub-block {
  margin-top: 20px;
  padding-top: 18px;
  border-top: 1px solid rgba(148, 163, 184, 0.12);
}

.sub-block h3 {
  font-size: 14px;
  font-weight: 700;
  color: #e2e8f0;
  margin: 0 0 12px;
}

.sub-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 12px;
}

.sub-head h3 {
  margin: 0;
}

.code-title {
  display: inline-flex;
  align-items: center;
  gap: 7px;
}

.schema-table {
  display: flex;
  flex-direction: column;
  border: 1px solid rgba(148, 163, 184, 0.14);
  border-radius: 12px;
  overflow: hidden;
  background: rgba(2, 6, 23, 0.52);
}

.schema-row {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 10px;
  padding: 12px 14px;
  border-bottom: 1px solid rgba(148, 163, 184, 0.1);
}

.schema-row:last-child {
  border-bottom: 0;
}

.schema-left {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.field-name {
  font-size: 13px;
  font-weight: 600;
  color: #a5b4fc;
}

.field-meta {
  font-size: 12px;
  color: #64748b;
}

.req-tag {
  font-size: 11px;
  font-weight: 600;
  padding: 1px 6px;
  border-radius: 6px;
  background: rgba(244, 63, 94, 0.14);
  color: #fda4af;
}

.schema-desc {
  font-size: 13px;
  color: #cbd5e1;
  line-height: 1.55;
}

.example-chip {
  font-size: 12px;
  color: #94a3b8;
  margin-left: 6px;
}

.resp-desc {
  font-size: 13px;
  color: #94a3b8;
  margin: 0 0 10px;
}

.tab-pills {
  display: inline-flex;
  gap: 6px;
}

.tab-pill {
  padding: 4px 10px;
  border-radius: 8px;
  border: 1px solid rgba(148, 163, 184, 0.18);
  background: rgba(15, 23, 42, 0.7);
  color: #94a3b8;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}

.tab-pill.active {
  background: rgba(99, 102, 241, 0.22);
  border-color: rgba(129, 140, 248, 0.45);
  color: #ffffff;
}

.tab-pill.active.status-ok {
  background: rgba(16, 185, 129, 0.2);
  border-color: rgba(16, 185, 129, 0.45);
  color: #6ee7b7;
}

.tab-pill.active.status-err {
  background: rgba(244, 63, 94, 0.2);
  border-color: rgba(244, 63, 94, 0.45);
  color: #fda4af;
}

.variant-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 10px;
}

.variant-btn {
  padding: 4px 10px;
  border-radius: 8px;
  border: 1px solid rgba(148, 163, 184, 0.16);
  background: rgba(2, 6, 23, 0.55);
  color: #94a3b8;
  font-size: 12px;
  cursor: pointer;
}

.variant-btn.active {
  border-color: rgba(129, 140, 248, 0.45);
  color: #e2e8f0;
  background: rgba(99, 102, 241, 0.14);
}

.code-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.copy-code-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 10px;
  border-radius: 8px;
  border: 1px solid rgba(148, 163, 184, 0.2);
  background: rgba(30, 41, 59, 0.7);
  color: #cbd5e1;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}

.copy-code-btn:hover {
  color: #ffffff;
  border-color: rgba(129, 140, 248, 0.45);
}

.code-block {
  margin: 0;
  padding: 14px 16px;
  border-radius: 12px;
  background: rgba(2, 6, 23, 0.84);
  border: 1px solid rgba(148, 163, 184, 0.16);
  color: #e2e8f0;
  font-size: 12.5px;
  line-height: 1.65;
  overflow-x: auto;
}

.text-indigo {
  color: #818cf8;
}

.text-emerald {
  color: #34d399;
}

.spin {
  animation: spin 0.9s linear infinite;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

@media (max-width: 900px) {
  .api-layout {
    grid-template-columns: 1fr;
  }
  .api-sidebar {
    position: static;
  }
}
</style>
