'use strict'
// Remote model metadata catalog backed by https://models.dev/api.json.
// Caches a slimmed, normalized snapshot in userData with a 24h TTL so startup
// never blocks on network and offline launches seamlessly fall back to cache
// or the bundled registry.

const fs = require('node:fs')
const fsp = require('node:fs/promises')
const path = require('node:path')
const { app } = require('electron')
const { appFetch } = require('./http.cjs')

const MODELS_DEV_URL = 'https://models.dev/api.json'
const CATALOG_TTL_MS = 24 * 60 * 60 * 1000
const FETCH_TIMEOUT_MS = 8000

const TRACKED_PROVIDERS = [
  'deepseek',
  'zhipuai',
  'zhipuai-coding-plan',
  'moonshotai-cn',
  'kimi-code-plan-cn',
  'alibaba-cn',
  'alibaba-coding-plan-cn',
  'volcengine',
  'volcengine-coding-plan',
  'minimax-cn',
  'minimax-cn-coding-plan',
  'openai',
  'anthropic',
  'google',
  'xai',
  'opencode-go',
  'commandcode'
]

const NON_CHAT_ID = /(?:^|[-_/])(embed|embedding|rerank|whisper|tts|stt|dall-e|imagen|veo|wanx[\d.]*|wan\d[\d.]*|cogview|seedance|seedream|lyria|nano-banana|moderation|transcribe|realtime|audio|voice|sora|ocr|asr|mt|intent-detect|translation|live|image-01|h3-image|glm-image|gpt-image|grok-imagine|imageedit|image-gen|t2i|i2i|t2v|i2v|healthcare)(?:$|[-_/.])/i
const NON_CHAT_TYPES = new Set(['image', 'audio', 'video', 'embedding', 'rerank', 'moderation'])

function catalogPath () {
  return path.join(app.getPath('userData'), 'model-catalog.json')
}

function normalizeModelId (id) {
  let value = String(id || '').trim().toLowerCase()
  if (!value) return ''
  const slash = value.lastIndexOf('/')
  if (slash !== -1) value = value.slice(slash + 1)
  value = value
    .replace(/-(?:20\d{6}|\d{6}|20\d{2}-\d{2}-\d{2})$/, '')
    .replace(/[._]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
  return value
}

function isChatModel (modelId, entry) {
  if (!modelId) return false
  if (entry?.status === 'deprecated') return false
  if (entry?.type && NON_CHAT_TYPES.has(String(entry.type).toLowerCase())) return false
  const outputs = entry?.modalities?.output
  if (Array.isArray(outputs) && outputs.length > 0 && !outputs.includes('text')) return false
  if (NON_CHAT_ID.test(modelId)) return false
  return true
}

function cleanDisplayName (name) {
  const text = String(name || '').trim()
  return text.replace(/^[A-Za-z0-9.\s&_-]{2,28}:\s+/, '')
}

function toCompactModel (id, entry) {
  const inputs = Array.isArray(entry?.modalities?.input) ? entry.modalities.input : ['text']
  const input = inputs.includes('image') ? ['text', 'image'] : ['text']
  const capabilities = []
  if (entry?.tool_call) capabilities.push('tools')
  if (entry?.reasoning) capabilities.push('reasoning')
  const contextWindow = typeof entry?.limit?.context === 'number' && entry.limit.context > 0
    ? entry.limit.context
    : undefined
  return {
    id,
    name: cleanDisplayName(entry?.name || id),
    ...(contextWindow ? { contextWindow } : {}),
    input,
    capabilities,
    ...(entry?.release_date ? { releaseDate: String(entry.release_date) } : {})
  }
}

function sortNewestFirst (models) {
  return models.sort((a, b) => {
    const da = a.releaseDate || ''
    const db = b.releaseDate || ''
    if (da !== db) return db.localeCompare(da)
    return a.id.localeCompare(b.id)
  })
}

function buildSnapshot (raw) {
  const providers = {}
  const byNormId = {}

  const indexEntry = (compact, prefer) => {
    const norm = normalizeModelId(compact.id)
    if (!norm) return
    const existing = byNormId[norm]
    if (!existing) {
      byNormId[norm] = {
        name: compact.name,
        ...(compact.contextWindow ? { contextWindow: compact.contextWindow } : {}),
        input: compact.input,
        capabilities: compact.capabilities,
        ...(compact.releaseDate ? { releaseDate: compact.releaseDate } : {})
      }
      return
    }
    const mergedInput = existing.input.includes('image') || compact.input.includes('image')
      ? ['text', 'image']
      : ['text']
    const mergedCaps = Array.from(new Set([...existing.capabilities, ...compact.capabilities]))
    const releaseDate = (compact.releaseDate || '') > (existing.releaseDate || '')
      ? compact.releaseDate
      : existing.releaseDate
    byNormId[norm] = {
      name: prefer ? compact.name : (existing.name || compact.name),
      contextWindow: prefer
        ? (compact.contextWindow ?? existing.contextWindow)
        : (existing.contextWindow ?? compact.contextWindow),
      input: mergedInput,
      capabilities: mergedCaps,
      ...(releaseDate ? { releaseDate } : {})
    }
  }

  for (const [providerId, provider] of Object.entries(raw || {})) {
    const modelsObj = provider?.models
    if (!modelsObj || typeof modelsObj !== 'object') continue
    const tracked = TRACKED_PROVIDERS.includes(providerId)
    const list = []
    for (const [key, entry] of Object.entries(modelsObj)) {
      const modelId = String(entry?.id || key || '').trim()
      if (!isChatModel(modelId, entry)) continue
      const compact = toCompactModel(modelId, entry)
      indexEntry(compact, tracked)
      if (tracked) list.push(compact)
    }
    if (tracked && list.length) {
      providers[providerId] = sortNewestFirst(list)
    }
  }

  return {
    version: 2,
    source: 'models.dev',
    fetchedAt: Date.now(),
    providers,
    byNormId
  }
}

let cached = null
let inflight = null

function loadCached () {
  if (cached) return cached
  try {
    const raw = JSON.parse(fs.readFileSync(catalogPath(), 'utf8'))
    if (raw && raw.version === 2 && raw.providers && raw.byNormId) {
      cached = raw
      return cached
    }
  } catch {
    // Missing or unreadable cache is fine; fall back to bundled catalog.
  }
  return null
}

async function saveCached (snapshot) {
  const file = catalogPath()
  const tmp = `${file}.${process.pid}.tmp`
  await fsp.mkdir(path.dirname(file), { recursive: true })
  await fsp.writeFile(tmp, JSON.stringify(snapshot), 'utf8')
  await fsp.rename(tmp, file)
  cached = snapshot
}

function isStale (snapshot) {
  if (!snapshot?.fetchedAt) return true
  return Date.now() - snapshot.fetchedAt > CATALOG_TTL_MS
}

async function refresh () {
  if (inflight) return inflight
  inflight = (async () => {
    try {
      const response = await appFetch(MODELS_DEV_URL, {
        headers: { accept: 'application/json', 'user-agent': 'Carrel' },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
      })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      const raw = await response.json()
      const snapshot = buildSnapshot(raw)
      await saveCached(snapshot)
      return { ok: true, catalog: snapshot }
    } catch (err) {
      return { ok: false, catalog: loadCached(), message: err?.message || '拉取模型目录失败' }
    } finally {
      inflight = null
    }
  })()
  return inflight
}

function ensureFresh (onUpdated) {
  const current = loadCached()
  if (!isStale(current)) return current
  void refresh().then((res) => {
    if (res.ok && res.catalog) onUpdated?.(res.catalog)
  })
  return current
}

module.exports = {
  CATALOG_TTL_MS,
  loadCached,
  isStale,
  refresh,
  ensureFresh,
  normalizeModelId,
  buildSnapshot
}
