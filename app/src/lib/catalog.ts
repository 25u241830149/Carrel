import { bundledCatalog } from '@cherrystudio/provider-registry/data'
import type {
  AuthMethod, CredentialSource, EndpointPreset, InputModality, ModelCapability, ModelPreset,
  OAuthPreset, Protocol, ProviderPreset, RemoteCatalogMeta, RemoteCatalogSnapshot
} from '../types'
import { GCMP_PRESETS } from './catalog/gcmp.ts'

/**
 * Provider/model catalog backed by @cherrystudio/provider-registry (MIT) and
 * hot-enriched at runtime by the cached https://models.dev/api.json snapshot.
 */

const CATALOG = bundledCatalog as unknown as {
  providers: { providers: readonly RegistryProvider[] }
  models: { models: readonly RegistryModel[] }
  providerModels: { overrides: readonly RegistryOverride[] }
}

interface RegistryProvider {
  id: string
  name: string
  defaultChatEndpoint: string | null
  modelListSource?: 'api' | 'registry'
  authMethods?: string[]
  endpointConfigs?: Record<string, { baseUrl?: string }>
}

interface RegistryModel {
  id: string
  name: string
  capabilities?: string[]
  inputModalities?: string[]
  outputModalities?: string[]
  contextWindow?: number
  ownedBy?: string
}

interface RegistryOverride {
  providerId: string
  modelId: string
  apiModelId?: string
  name?: string
  disabled?: boolean
  endpointTypes?: string[]
  capabilities?: { add?: string[]; remove?: string[] }
  limits?: { contextWindow?: number }
  inputModalities?: string[]
}

const PROTOCOL_OF: Record<string, Protocol> = {
  'openai-chat-completions': 'openai-chat',
  'openai-responses': 'openai-responses',
  'anthropic-messages': 'anthropic-messages',
  'google-generate-content': 'google-generate-content'
}

const NON_CHAT_ID = /(?:^|[-_/])(embed|embedding|rerank|whisper|tts|stt|dall-e|imagen|veo|wanx[\d.]*|wan\d[\d.]*|cogview|seedance|seedream|lyria|nano-banana|moderation|transcribe|realtime|audio|voice|sora|ocr|asr|mt|intent-detect|translation|live|image-01|h3-image|glm-image|gpt-image|grok-imagine|imageedit|image-gen|t2i|i2i|t2v|i2v|babbage|davinci|healthcare)(?:$|[-_/.])/i
const NON_CHAT_CAPS = new Set(['embedding', 'rerank', 'image-generation', 'video-generation', 'text-to-speech', 'speech-to-text'])

export function normalizeModelId (id: string): string {
  let value = String(id || '').trim().toLowerCase()
  if (!value) return ''
  const slash = value.lastIndexOf('/')
  if (slash !== -1) value = value.slice(slash + 1)
  return value
    .replace(/-(?:20\d{6}|\d{6}|20\d{2}-\d{2}-\d{2})$/, '')
    .replace(/[._]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
}

export function cleanDisplayName (name: string): string {
  return String(name || '').trim().replace(/^[A-Za-z0-9.\s&_-]{2,28}:\s+/, '')
}

function isChatModel (modelId: string, model?: RegistryModel): boolean {
  if (!modelId || NON_CHAT_ID.test(modelId)) return false
  if (model) {
    if (Array.isArray(model.outputModalities) && model.outputModalities.length > 0 && !model.outputModalities.includes('text')) {
      return false
    }
    if ((model.capabilities ?? []).some((cap) => NON_CHAT_CAPS.has(cap))) return false
  }
  return true
}

const CAPABILITY: Record<string, ModelCapability> = {
  'function-call': 'tools',
  reasoning: 'reasoning'
}

function extractCapabilities (raw: Iterable<string>): ModelCapability[] {
  const out: ModelCapability[] = []
  for (const item of raw) {
    const mapped = CAPABILITY[item]
    if (mapped && !out.includes(mapped)) out.push(mapped)
  }
  return out
}

const modelById = new Map<string, RegistryModel>()
const bundledByNormId = new Map<string, RemoteCatalogMeta>()

for (const model of CATALOG.models.models) {
  modelById.set(model.id, model)
  if (!isChatModel(model.id, model)) continue
  const norm = normalizeModelId(model.id)
  if (!norm) continue
  const input: InputModality[] = (model.inputModalities ?? []).includes('image') ? ['text', 'image'] : ['text']
  const capabilities = extractCapabilities(model.capabilities ?? [])
  const existing = bundledByNormId.get(norm)
  if (!existing) {
    bundledByNormId.set(norm, {
      name: cleanDisplayName(model.name),
      contextWindow: model.contextWindow,
      input,
      capabilities
    })
  } else {
    bundledByNormId.set(norm, {
      name: existing.name || cleanDisplayName(model.name),
      contextWindow: existing.contextWindow ?? model.contextWindow,
      input: existing.input.includes('image') || input.includes('image') ? ['text', 'image'] : ['text'],
      capabilities: Array.from(new Set([...existing.capabilities, ...capabilities]))
    })
  }
}

// ─── remote catalog cache (hot-updated from main process) ──────────────────

let remoteCatalog: RemoteCatalogSnapshot | null = null

export function setRemoteCatalog (snapshot: RemoteCatalogSnapshot | null): void {
  remoteCatalog = snapshot
}

export function getRemoteCatalog (): RemoteCatalogSnapshot | null {
  return remoteCatalog
}

export function lookupCatalogMeta (modelId: string, modelsDevId?: string): RemoteCatalogMeta | undefined {
  const norm = normalizeModelId(modelId)
  if (!norm) return undefined
  if (modelsDevId && remoteCatalog?.providers[modelsDevId]) {
    const list = remoteCatalog.providers[modelsDevId]
    const exact = list.find((item) => item.id === modelId) ?? list.find((item) => normalizeModelId(item.id) === norm)
    if (exact) {
      return {
        name: exact.name,
        contextWindow: exact.contextWindow,
        input: exact.input,
        capabilities: exact.capabilities,
        releaseDate: exact.releaseDate
      }
    }
  }
  return remoteCatalog?.byNormId[norm] ?? bundledByNormId.get(norm)
}

// ─── curated provider definitions ──────────────────────────────────────────

const GROUP_ORDER = ['国内直连', '海外直连', '订阅通道', '聚合/套餐']

const CURATED: Array<[string, string]> = [
  ['deepseek', '国内直连'],
  ['zhipu', '国内直连'],
  ['moonshot', '国内直连'],
  ['dashscope', '国内直连'],
  ['doubao', '国内直连'],
  ['minimax', '国内直连'],
  ['openai', '海外直连'],
  ['anthropic', '海外直连'],
  ['gemini', '海外直连'],
  ['grok', '海外直连'],
  ['openai-codex', '订阅通道'],
  ['opencode', '聚合/套餐']
]

const DISPLAY_NAME: Record<string, string> = {
  deepseek: 'DeepSeek',
  zhipu: '智谱 GLM',
  moonshot: 'Kimi',
  dashscope: '阿里云百炼',
  doubao: '火山方舟',
  minimax: 'MiniMax',
  openai: 'OpenAI',
  anthropic: 'Anthropic',
  gemini: 'Gemini',
  grok: 'Grok',
  'openai-codex': 'ChatGPT 订阅（Codex）',
  opencode: 'OpenCode Go'
}

const BASE_URL_OVERRIDE: Record<string, string> = {
  deepseek: 'https://api.deepseek.com/v1',
  zhipu: 'https://open.bigmodel.cn/api/paas/v4',
  moonshot: 'https://api.moonshot.cn/v1',
  dashscope: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
  doubao: 'https://ark.cn-beijing.volces.com/api/v3',
  minimax: 'https://api.minimaxi.com/v1',
  openai: 'https://api.openai.com/v1',
  anthropic: 'https://api.anthropic.com',
  gemini: 'https://generativelanguage.googleapis.com',
  grok: 'https://api.x.ai/v1'
}

const MODELS_DEV_ID: Record<string, string> = {
  deepseek: 'deepseek',
  zhipu: 'zhipuai',
  moonshot: 'moonshotai-cn',
  dashscope: 'alibaba-cn',
  doubao: 'volcengine',
  minimax: 'minimax-cn',
  openai: 'openai',
  anthropic: 'anthropic',
  gemini: 'google',
  grok: 'xai',
  'openai-codex': 'openai',
  opencode: 'opencode-go',
  commandcode: 'commandcode'
}

const ENDPOINTS: Record<string, EndpointPreset[]> = {
  zhipu: [
    { id: 'standard', label: '标准 API', baseUrl: 'https://open.bigmodel.cn/api/paas/v4', modelsDevId: 'zhipuai' },
    {
      id: 'coding',
      label: 'Coding Plan',
      baseUrl: 'https://open.bigmodel.cn/api/coding/paas/v4',
      modelsDevId: 'zhipuai-coding-plan'
    }
  ],
  moonshot: [
    { id: 'standard', label: '标准 API', baseUrl: 'https://api.moonshot.cn/v1', modelsDevId: 'moonshotai-cn' },
    {
      id: 'coding',
      label: 'Kimi Code',
      baseUrl: 'https://api.kimi.com/coding/v1',
      modelsDevId: 'kimi-code-plan-cn'
    }
  ],
  dashscope: [
    { id: 'standard', label: '标准 API', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', modelsDevId: 'alibaba-cn' },
    {
      id: 'coding',
      label: 'Coding Plan',
      baseUrl: 'https://coding.dashscope.aliyuncs.com/v1',
      modelsDevId: 'alibaba-coding-plan-cn'
    }
  ],
  doubao: [
    { id: 'standard', label: '标准 API', baseUrl: 'https://ark.cn-beijing.volces.com/api/v3', modelsDevId: 'volcengine' },
    {
      id: 'coding',
      label: 'Coding Plan',
      baseUrl: 'https://ark.cn-beijing.volces.com/api/coding/v3',
      modelsDevId: 'volcengine-coding-plan'
    }
  ],
  minimax: [
    { id: 'standard', label: '标准 API', baseUrl: 'https://api.minimaxi.com/v1', modelsDevId: 'minimax-cn' },
    {
      id: 'coding',
      label: 'M Plan',
      baseUrl: 'https://api.minimaxi.com/v1',
      modelsDevId: 'minimax-cn-coding-plan'
    }
  ]
}

const AUTH_OVERRIDE: Record<string, AuthMethod[]> = {
  gemini: ['api-key'],
  'openai-codex': ['oauth', 'external-cli']
}

const CLI_SOURCES: Record<string, CredentialSource[]> = {
  'openai-codex': ['codex']
}

const OAUTH: Record<string, OAuthPreset> = {
  'openai-codex': {
    authorizationEndpoint: 'https://auth.openai.com/oauth/authorize',
    tokenEndpoint: 'https://auth.openai.com/oauth/token',
    scopes: ['openid', 'profile', 'email', 'offline_access'],
    clientId: 'app_EMoamEEZ73f0CkXaXp7hrann',
    redirectPort: 1455,
    redirectPath: '/auth/callback',
    extraAuthParams: {
      id_token_add_organizations: 'true',
      codex_cli_simplified_flow: 'true',
      originator: 'codex_cli_rs'
    }
  }
}

/**
 * Curated wire model ids (newest flagships first) for each provider so every
 * vendor ships accurate, callable API ids even offline. Metadata is hydrated
 * from @cherrystudio/provider-registry 0.10.4 and overridden by models.dev.
 */
const CURATED_WIRE_IDS: Record<string, string[]> = {
  deepseek: [
    'deepseek-v4-pro',
    'deepseek-flash',
    'deepseek-v4-flash',
    'deepseek-v4-flash-vision-exp',
    'deepseek-v4.1-flash',
    'deepseek-chat',
    'deepseek-reasoner'
  ],
  zhipu: [
    'glm-5.4',
    'glm-5.3',
    'glm-5.3-flash',
    'glm-5.2',
    'glm-5.2-fast',
    'glm-5.1',
    'glm-5',
    'glm-5v-turbo',
    'glm-4.7',
    'glm-4.7-flash'
  ],
  moonshot: [
    'kimi-k3.1-pro',
    'kimi-k3.1-pro-highspeed',
    'kimi-k3',
    'kimi-k3-fast',
    'kimi-k2.7-code',
    'kimi-k2.7-code-highspeed',
    'kimi-k2.6',
    'kimi-k2.5',
    'kimi-latest'
  ],
  dashscope: [
    'qwen4-max',
    'qwen4-35b-a3b',
    'qwen3.8-max',
    'qwen3.8-flash',
    'qwen3.7-max',
    'qwen3.7-plus',
    'qwen3-vl-plus',
    'glm-5.4',
    'kimi-k3.1-pro',
    'MiniMax/MiniMax-M4',
    'qwen3.6-plus',
    'qwen3.6-flash',
    'qwen-plus',
    'qwen-flash',
    'qwen3-coder-plus',
    'deepseek-v4-pro',
    'deepseek-v4-flash'
  ],
  doubao: [
    'doubao-seed-2-2-turbo-261215',
    'deepseek-v4-1-flash-261214',
    'glm-5-4-261123',
    'kimi-k3-1-pro-261024',
    'doubao-seed-2-1-pro-260628',
    'doubao-seed-2-1-lite-260915',
    'doubao-seed-2-1-turbo-260628',
    'deepseek-v4-pro-ga-260813',
    'deepseek-v4-flash-ga-260731',
    'doubao-seed-2-0-pro-260215',
    'doubao-seed-2-0-lite-260428',
    'doubao-seed-1-8-251228'
  ],
  minimax: [
    'MiniMax-M4',
    'MiniMax-M4-Highspeed',
    'MiniMax-M3.1-Flash',
    'MiniMax-M3',
    'DeepSeek-Flash',
    'MiniMax-M2.7',
    'MiniMax-M2.7-highspeed'
  ],
  openai: [
    'gpt-6.3-astra',
    'gpt-6.2-sol',
    'gpt-6.2-astra',
    'gpt-6-luna',
    'gpt-5.4',
    'gpt-5.4-mini',
    'gpt-6.1-sol',
    'gpt-6.1-terra',
    'gpt-6-astra',
    'gpt-6-sol',
    'gpt-5.6-sol',
    'gpt-5.5',
    'o3',
    'o4-mini',
    'gpt-4.1',
    'gpt-4o'
  ],
  anthropic: [
    'claude-opus-5-5',
    'claude-sonnet-5-5',
    'claude-haiku-5-5',
    'claude-fable-5-2',
    'claude-fable-5-1',
    'claude-opus-5',
    'claude-sonnet-5',
    'claude-opus-4-8',
    'claude-opus-4-7',
    'claude-sonnet-4-6',
    'claude-haiku-4-5'
  ],
  gemini: [
    'gemini-4-carbon',
    'gemini-4-neon',
    'gemini-4-hydrogen',
    'gemini-4-argon',
    'gemini-3.8-flash',
    'gemini-3.5-flash-lite',
    'gemini-3.7-flash',
    'gemini-3.6-flash',
    'gemini-3.5-flash',
    'gemini-3.1-pro-preview',
    'gemini-2.5-pro',
    'gemini-2.5-flash'
  ],
  grok: [
    'grok-4.7',
    'grok-4.6',
    'grok-4.5',
    'grok-4.3',
    'grok-build-0.1',
    'grok-4',
    'grok-4-fast',
    'grok-code-fast-1',
    'grok-3',
    'grok-3-mini'
  ],
  'openai-codex': [
    'gpt-6.3-astra',
    'gpt-6.2-sol',
    'gpt-6.2-astra',
    'gpt-6.1-sol',
    'gpt-6-sol',
    'gpt-6-luna',
    'gpt-6.1-terra',
    'gpt-6-astra',
    'gpt-5.6-sol',
    'gpt-5.6-luna',
    'gpt-5.6-terra',
    'gpt-5.5',
    'gpt-5.4',
    'gpt-5.4-mini',
    'gpt-5.3-codex-spark'
  ],
  opencode: [
    'qwen4-max',
    'qwen3.8-max',
    'deepseek-v4-pro',
    'deepseek-v4.1-flash',
    'glm-5.4',
    'kimi-k3.1-pro',
    'minimax-m4',
    'gpt-6-luna',
    'grok-4.7',
    'gemini-4-argon',
    'claude-haiku-5-5',
    'hy4',
    'step-5'
  ]
}

function vendorName (id: string, registryName: string): string {
  const mapped = DISPLAY_NAME[id]
  if (mapped) return mapped
  return /^[a-z]/.test(registryName) ? registryName[0].toUpperCase() + registryName.slice(1) : registryName
}

function modelProtocol (types: string[] | undefined, fallback: Protocol): Protocol {
  const supported = (types ?? []).map((type) => PROTOCOL_OF[type]).filter(Boolean)
  if (!supported.length) return fallback
  return supported.includes(fallback) ? fallback : supported[0]
}

function overrideToPreset (override: RegistryOverride, fallback: Protocol): ModelPreset | null {
  if (override.disabled) return null
  const base = modelById.get(override.modelId)
  const wireId = override.apiModelId || override.modelId
  if (!isChatModel(wireId, base)) return null
  const removed = new Set(override.capabilities?.remove ?? [])
  const raw = new Set([...(base?.capabilities ?? []), ...(override.capabilities?.add ?? [])])
  const capabilities = extractCapabilities([...raw].filter((item) => !removed.has(item)))
  const image = (override.inputModalities ?? base?.inputModalities ?? []).includes('image')
  const input: InputModality[] = image ? ['text', 'image'] : ['text']
  const protocol = modelProtocol(override.endpointTypes, fallback)
  return {
    id: wireId,
    apiModelId: wireId,
    name: cleanDisplayName(base?.name ?? override.name ?? wireId),
    protocol: protocol === fallback ? undefined : protocol,
    contextWindow: override.limits?.contextWindow ?? base?.contextWindow,
    input,
    capabilities
  }
}

function wireIdToPreset (wireId: string): ModelPreset {
  const norm = normalizeModelId(wireId)
  const meta = bundledByNormId.get(norm)
  return {
    id: wireId,
    apiModelId: wireId,
    name: cleanDisplayName(meta?.name ?? wireId),
    contextWindow: meta?.contextWindow,
    input: meta?.input ?? ['text'],
    capabilities: meta?.capabilities ?? []
  }
}

function buildModelsForProvider (providerId: string, protocol: Protocol): ModelPreset[] {
  const overrides = CATALOG.providerModels.overrides
    .filter((override) => override.providerId === providerId)
    .map((override) => overrideToPreset(override, protocol))
    .filter((model): model is ModelPreset => Boolean(model))

  const byId = new Map<string, ModelPreset>()
  const byNorm = new Map<string, ModelPreset>()
  for (const item of overrides) {
    if (!byId.has(item.id)) byId.set(item.id, item)
    const norm = normalizeModelId(item.id)
    if (norm && !byNorm.has(norm)) byNorm.set(norm, item)
  }

  const ordered: ModelPreset[] = []
  const seen = new Set<string>()
  const push = (model: ModelPreset) => {
    const key = model.id.toLowerCase()
    if (seen.has(key)) return
    seen.add(key)
    ordered.push(model)
  }

  for (const wireId of CURATED_WIRE_IDS[providerId] ?? []) {
    const matched = byId.get(wireId) ?? byNorm.get(normalizeModelId(wireId))
    if (matched) {
      push({ ...matched, id: wireId, apiModelId: wireId })
    } else {
      push(wireIdToPreset(wireId))
    }
  }

  // Append remaining chat overrides from Cherry 0.10.4 (preserving newest flagships first).
  const curatedNorms = new Set(ordered.map((m) => normalizeModelId(m.id)))
  for (const item of overrides) {
    const norm = normalizeModelId(item.id)
    if (curatedNorms.has(norm)) continue
    curatedNorms.add(norm)
    push(item)
  }

  return ordered
}

function buildPreset (provider: RegistryProvider): ProviderPreset | null {
  const protocol = provider.defaultChatEndpoint ? PROTOCOL_OF[provider.defaultChatEndpoint] : undefined
  if (!protocol) return null
  const baseUrl = BASE_URL_OVERRIDE[provider.id] ??
    provider.endpointConfigs?.[provider.defaultChatEndpoint!]?.baseUrl?.replace(/\/$/, '') ?? ''
  const models = buildModelsForProvider(provider.id, protocol)
  const auth = AUTH_OVERRIDE[provider.id] ??
    ((provider.authMethods ?? ['api-key']).map((method) => method === 'api-key' ? 'api-key' : method as AuthMethod))
  return {
    id: provider.id,
    name: vendorName(provider.id, provider.name),
    protocol,
    baseUrl,
    auth,
    oauth: OAUTH[provider.id],
    sources: CLI_SOURCES[provider.id],
    endpoints: ENDPOINTS[provider.id],
    modelsDevId: MODELS_DEV_ID[provider.id],
    modelList: provider.id === 'openai-codex'
      ? 'api'
      : (provider.modelListSource === 'registry' ? 'registry' : 'api'),
    models
  }
}

const REGISTRY_PRESETS: ProviderPreset[] = CURATED.flatMap(([id, group]) => {
  const provider = CATALOG.providers.providers.find((item) => item.id === id)
  const preset = provider ? buildPreset(provider) : null
  return preset ? [{ ...preset, group }] : []
})

const GCMP_ENTRIES: ProviderPreset[] = GCMP_PRESETS.map((preset) => ({ ...preset, group: '聚合/套餐' }))

export const CATALOG_PRESETS: ProviderPreset[] = [...REGISTRY_PRESETS, ...GCMP_ENTRIES]
  .sort((a, b) => GROUP_ORDER.indexOf(a.group ?? '') - GROUP_ORDER.indexOf(b.group ?? ''))

/** Resolves the active endpoint preset for a provider, if it offers route switching. */
export function endpointOf (preset: ProviderPreset | undefined, endpointId?: string): EndpointPreset | undefined {
  if (!preset?.endpoints?.length) return undefined
  return preset.endpoints.find((item) => item.id === (endpointId || 'standard')) ?? preset.endpoints[0]
}

/**
 * Returns the hot-updated built-in model list for a preset + endpoint:
 * - Coding Plan endpoints prefer the matching models.dev Coding Plan list when cached.
 * - Standard / registry endpoints keep curated flagships first and hot-append
 *   newly published models from the cached models.dev snapshot.
 */
export function hotPresetModels (preset: ProviderPreset | undefined, endpointId?: string): ModelPreset[] {
  if (!preset) return []
  const endpoint = endpointOf(preset, endpointId)
  const modelsDevId = endpoint?.modelsDevId ?? preset.modelsDevId
  const remoteList = modelsDevId ? remoteCatalog?.providers[modelsDevId] : undefined

  const hydrate = (model: ModelPreset): ModelPreset => {
    const meta = lookupCatalogMeta(model.apiModelId ?? model.id, modelsDevId)
    if (!meta) return model
    return {
      ...model,
      name: model.name || meta.name,
      contextWindow: meta.contextWindow ?? model.contextWindow,
      input: meta.input.includes('image') || model.input?.includes('image') ? ['text', 'image'] : ['text'],
      capabilities: Array.from(new Set([...(model.capabilities ?? []), ...meta.capabilities]))
    }
  }

  // Coding Plan endpoints have their own allowed model lineup in models.dev.
  if (endpoint && endpoint.id !== 'standard' && remoteList?.length) {
    return remoteList.map((item) => ({
      id: item.id,
      apiModelId: item.id,
      name: cleanDisplayName(item.name),
      contextWindow: item.contextWindow,
      input: item.input,
      capabilities: item.capabilities
    }))
  }

  const base = preset.models.map(hydrate)
  if (!remoteList?.length) return base

  // For OpenAI Codex, keep Codex-eligible GPT-5/6/Codex models until `/models` is pulled.
  if (preset.id === 'openai-codex') {
    const seenNorm = new Set(base.map((m) => normalizeModelId(m.apiModelId ?? m.id)))
    const extras: ModelPreset[] = []
    for (const item of remoteList) {
      if (!/^gpt-[56]|codex/i.test(item.id)) continue
      const norm = normalizeModelId(item.id)
      if (!norm || seenNorm.has(norm)) continue
      seenNorm.add(norm)
      extras.push({
        id: item.id,
        apiModelId: item.id,
        name: cleanDisplayName(item.name),
        contextWindow: item.contextWindow,
        input: item.input,
        capabilities: item.capabilities
      })
    }
    return [...extras, ...base]
  }

  // Standard & aggregator providers: put the live models.dev lineup (newest releaseDate first)
  // ahead of older bundled fallback entries so freshly released models always appear at the top.
  const baseByNorm = new Map<string, ModelPreset>()
  for (const item of base) {
    const norm = normalizeModelId(item.apiModelId ?? item.id)
    if (norm && !baseByNorm.has(norm)) baseByNorm.set(norm, item)
  }
  const merged: ModelPreset[] = []
  const seen = new Set<string>()
  for (const item of remoteList) {
    const norm = normalizeModelId(item.id)
    const fallback = norm ? baseByNorm.get(norm) : undefined
    const key = item.id.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    merged.push({
      id: item.id,
      apiModelId: item.id,
      name: cleanDisplayName(item.name || fallback?.name || item.id),
      protocol: fallback?.protocol,
      contextWindow: item.contextWindow ?? fallback?.contextWindow,
      input: item.input.includes('image') || fallback?.input?.includes('image') ? ['text', 'image'] : ['text'],
      capabilities: Array.from(new Set([...(fallback?.capabilities ?? []), ...item.capabilities]))
    })
  }
  const remoteNorms = new Set(merged.map((m) => normalizeModelId(m.id)))
  for (const item of base) {
    const norm = normalizeModelId(item.apiModelId ?? item.id)
    if (norm && remoteNorms.has(norm)) continue
    const key = item.id.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    merged.push(item)
  }
  return merged
}
