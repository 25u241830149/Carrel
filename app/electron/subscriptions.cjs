'use strict'
// ChatGPT Codex CLI credential import: reads the user's local Codex CLI auth
// file into encrypted storage and refreshes tokens before expiry so personal
// interactive usage works smoothly alongside Codex CLI.

const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const store = require('./store.cjs')
const { appFetch } = require('./http.cjs')

const cliKey = (id) => `${id}::cli`
const home = os.homedir()

const CODEX_CLIENT_ID = 'app_EMoamEEZ73f0CkXaXp7hrann'
const CODEX_VERSION = '0.178.0'

function decodeJwtPayload (token) {
  try {
    const part = String(token).split('.')[1]
    return JSON.parse(Buffer.from(part.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'))
  } catch {
    return null
  }
}

function readJson (file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch {
    return null
  }
}

async function writeJsonAtomic (file, data) {
  const temp = `${file}.${process.pid}.${Date.now().toString(36)}.tmp`
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(temp, JSON.stringify(data, null, 2), 'utf8')
  for (let attempt = 0; ; attempt++) {
    try {
      fs.renameSync(temp, file)
      return
    } catch (err) {
      if (!['EPERM', 'EBUSY', 'EACCES'].includes(err.code) || attempt >= 4) throw err
      await new Promise((resolve) => setTimeout(resolve, 60 * (attempt + 1)))
    }
  }
}

const SOURCES = {
  codex: {
    label: 'Codex CLI',
    file: path.join(home, '.codex', 'auth.json'),
    read (data) {
      const tokens = data.tokens || data
      if (!tokens?.access_token) return null
      const claims = decodeJwtPayload(tokens.id_token) || {}
      const auth = claims['https://api.openai.com/auth'] || {}
      return {
        accessToken: tokens.access_token,
        refreshToken: tokens.refresh_token,
        idToken: tokens.id_token,
        expiresAt: decodeJwtPayload(tokens.access_token)?.exp * 1000 ||
          (data.last_refresh ? Date.parse(data.last_refresh) + 23 * 60 * 60 * 1000 : undefined),
        accountId: tokens.account_id || auth.chatgpt_account_id,
        account: claims.email || tokens.account_id || 'ChatGPT 账号'
      }
    },
    write (data, token) {
      data.tokens = {
        ...data.tokens,
        access_token: token.accessToken,
        ...(token.refreshToken ? { refresh_token: token.refreshToken } : {}),
        ...(token.idToken ? { id_token: token.idToken } : {})
      }
      data.last_refresh = new Date().toISOString()
      return data
    },
    tokenUrl: 'https://auth.openai.com/oauth/token',
    clientId: CODEX_CLIENT_ID
  }
}

/** Reads the CLI's own credential file without importing it. */
function detect (kind) {
  const source = SOURCES[kind]
  if (!source) return { found: false }
  const data = readJson(source.file)
  const found = data ? source.read(data) : null
  if (!found) return { found: false }
  return { found: true, account: found.account, expiresAt: found.expiresAt }
}

async function importFromCli (connectionId, kind) {
  const source = SOURCES[kind]
  if (!source) throw new Error('不支持的本机登录来源')
  const found = detect(kind)
  if (!found.found) throw new Error('没有找到本机登录信息，请先在 Codex CLI 中登录')
  const data = readJson(source.file)
  const credentials = source.read(data)
  await store.setSecret(cliKey(connectionId), JSON.stringify({
    connectionId,
    kind,
    accessToken: credentials.accessToken,
    refreshToken: credentials.refreshToken,
    idToken: credentials.idToken,
    accountId: credentials.accountId,
    clientId: credentials.clientId,
    expiresAt: credentials.expiresAt,
    account: credentials.account
  }))
  return { ok: true, message: `已导入 ${found.account}`, account: found.account }
}

async function readStored (connectionId) {
  const raw = await store.getSecret(cliKey(connectionId))
  if (!raw) return null
  try {
    return JSON.parse(raw)
  } catch {
    return null
  }
}

async function status (connectionId) {
  const stored = await readStored(connectionId)
  if (!stored?.accessToken) return { connected: false }
  const expired = Boolean(stored.expiresAt && stored.expiresAt < Date.now())
  return {
    connected: true,
    expired,
    account: stored.account,
    expiresAt: stored.expiresAt
  }
}

const refreshing = new Map()

async function renew (connectionId, stored) {
  if (!stored?.refreshToken) throw new Error('凭证已过期且没有 refresh_token，请重新登录 Codex CLI 后再导入')
  const source = SOURCES[stored.kind]
  if (!source) throw new Error('不支持的本机登录来源')
  const form = {
    grant_type: 'refresh_token',
    refresh_token: stored.refreshToken,
    client_id: stored.clientId || source.clientId
  }
  const response = await appFetch(source.tokenUrl, {
    method: 'POST',
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
      accept: 'application/json'
    },
    body: new URLSearchParams(form)
  })
  const text = await response.text()
  let data = {}
  try {
    data = JSON.parse(text)
  } catch {
    // keep raw text for error message
  }
  if (!response.ok || !data.access_token) {
    throw new Error(`刷新凭证失败（HTTP ${response.status}）：${data.error_description || data.error?.message || text || '未知错误'}`)
  }
  const token = {
    accessToken: data.access_token,
    refreshToken: data.refresh_token || stored.refreshToken,
    idToken: data.id_token || stored.idToken,
    expiresAt: data.expires_in ? Date.now() + data.expires_in * 1000 : stored.expiresAt,
    clientId: stored.clientId
  }
  const next = { ...stored, ...token }
  await store.setSecret(cliKey(connectionId), JSON.stringify(next))
  await writeBack(source, stored, token)
  return next
}

async function writeBack (source, previous, token) {
  const data = readJson(source.file)
  if (!data) return
  const current = source.read(data)
  if (!current || (current.refreshToken && current.refreshToken !== previous.refreshToken)) return
  try {
    await writeJsonAtomic(source.file, source.write(data, token))
  } catch {
    // The imported copy still works; the CLI keeps its own file.
  }
}

async function freshStored (connectionId) {
  const stored = await readStored(connectionId)
  if (!stored?.accessToken) throw new Error('该服务尚未导入订阅凭证')
  if (!stored.expiresAt || stored.expiresAt > Date.now() + 60_000) return stored
  if (refreshing.has(connectionId)) return refreshing.get(connectionId)
  const task = renew(connectionId, stored).finally(() => refreshing.delete(connectionId))
  refreshing.set(connectionId, task)
  return task
}

async function refreshAuth (connectionId) {
  const stored = await readStored(connectionId)
  if (!stored?.accessToken) throw new Error('该服务尚未导入订阅凭证')
  await renew(connectionId, stored)
  return { ok: true, message: '凭证已刷新' }
}

async function getAuth (route) {
  const stored = await freshStored(route.connectionId)
  const agent = `codex-tui/${CODEX_VERSION}`
  return {
    credential: stored.accessToken,
    headers: {
      'chatgpt-account-id': stored.accountId || '',
      originator: 'codex-tui',
      version: CODEX_VERSION,
      'user-agent': `${agent} (${process.platform === 'win32' ? 'Windows' : process.platform} ${os.release()}; ${process.arch === 'x64' ? 'x86_64' : process.arch}) codex_cli_rs/${CODEX_VERSION}`,
      'OpenAI-Beta': 'responses=experimental'
    }
  }
}

async function signout (connectionId) {
  await store.clearSecret(cliKey(connectionId))
}

module.exports = {
  detect, importFromCli, status, getAuth, refreshAuth, signout
}
