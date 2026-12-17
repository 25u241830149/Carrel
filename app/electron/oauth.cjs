'use strict'
// Official OAuth 2.0 (authorization-code + PKCE loopback flow).
// Tokens live in encrypted credential storage, never in state.json or renderer.

const { shell } = require('electron')
const crypto = require('node:crypto')
const http = require('node:http')
const os = require('node:os')
const store = require('./store.cjs')
const { appFetch } = require('./http.cjs')

const CALLBACK_TIMEOUT = 180000
const CODEX_VERSION = '0.178.0'
const CHATGPT_CODEX = /chatgpt\.com\/backend-api\/codex/
const tokenKey = (id) => `${id}::oauth`
const clientKey = (id) => `${id}::oauth-client`
const pending = new Map()

function base64url (buffer) {
  return buffer.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function pkce () {
  const verifier = base64url(crypto.randomBytes(32))
  const challenge = base64url(crypto.createHash('sha256').update(verifier).digest())
  return { verifier, challenge }
}

function decodeJwtPayload (token) {
  if (!token || typeof token !== 'string') return null
  try {
    const part = token.split('.')[1]
    if (!part) return null
    return JSON.parse(Buffer.from(part.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'))
  } catch {
    return null
  }
}

function extractOpenAIMeta (data) {
  const idClaims = decodeJwtPayload(data?.id_token) || {}
  const accessClaims = decodeJwtPayload(data?.access_token) || {}
  const auth = idClaims['https://api.openai.com/auth'] || accessClaims['https://api.openai.com/auth'] || {}
  const accountId = auth.chatgpt_account_id || undefined
  const account = idClaims.email || accessClaims.email || accountId || undefined
  const exp = accessClaims.exp ? accessClaims.exp * 1000 : undefined
  return { accountId, account, exp }
}

async function getToken (id) {
  const raw = await store.getSecret(tokenKey(id))
  if (!raw) return null
  try {
    return JSON.parse(raw)
  } catch {
    return null
  }
}

function saveToken (id, token) {
  return store.setSecret(tokenKey(id), JSON.stringify(token))
}

async function status (id) {
  const token = await getToken(id)
  return {
    connected: Boolean(token?.accessToken),
    expiresAt: token?.expiresAt,
    account: token?.account
  }
}

function closeServers (servers) {
  for (const srv of servers || []) {
    try { srv.close() } catch {}
  }
}

async function listenCallbackServers (port, onRequest) {
  const servers = []
  const primary = http.createServer(onRequest)
  await new Promise((resolve, reject) => {
    primary.once('error', reject)
    primary.listen(port, '127.0.0.1', resolve)
  })
  servers.push(primary)
  const actualPort = primary.address().port
  // When using localhost with a fixed port (e.g. 1455), also bind IPv6 ::1 on
  // a best-effort basis so browsers resolving localhost to ::1 succeed too.
  if (port) {
    try {
      const v6 = http.createServer(onRequest)
      await new Promise((resolve, reject) => {
        v6.once('error', reject)
        v6.listen(actualPort, '::1', resolve)
      })
      servers.push(v6)
    } catch {
      // IPv6 loopback may be unavailable or already dual-stacked; IPv4 stays active.
    }
  }
  return { servers, port: actualPort }
}

async function begin ({ connectionId, oauth, clientId, clientSecret }) {
  if (!oauth?.authorizationEndpoint || !oauth?.tokenEndpoint) throw new Error('该服务没有配置 OAuth 端点')
  const resolvedClientId = (clientId || oauth.clientId || '').trim()
  if (!resolvedClientId) throw new Error('请先填写 OAuth 客户端 ID')

  const { verifier, challenge } = pkce()
  const state = base64url(crypto.randomBytes(16))
  const desiredPort = Number(oauth.redirectPort) || 0
  const callbackPath = oauth.redirectPath || '/callback'

  closeServers(pending.get(connectionId))
  pending.delete(connectionId)

  let finishCallback = null
  let redirectUri = ''

  const onRequest = (request, response) => {
    const target = new URL(request.url, redirectUri)
    if (target.pathname !== callbackPath) {
      response.writeHead(404).end()
      return
    }
    const denied = target.searchParams.get('error')
    const deniedDesc = target.searchParams.get('error_description')
    const code = target.searchParams.get('code')
    const returnedState = target.searchParams.get('state')
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
    if (denied || !code) {
      response.end('<h3>授权未完成</h3><p>可以关闭此页面，回到 Carrel。</p>')
      finishCallback?.(new Error(`授权未完成：${deniedDesc || denied || '没有返回 code'}`))
      return
    }
    if (returnedState !== state) {
      response.end('<h3>授权校验失败</h3><p>可以关闭此页面。</p>')
      finishCallback?.(new Error('授权状态校验失败，请重试'))
      return
    }
    response.end('<h3>授权成功</h3><p>可以关闭此页面，回到 Carrel。</p>')
    finishCallback?.(null, code)
  }

  let servers
  let port
  try {
    const bound = await listenCallbackServers(desiredPort, onRequest)
    servers = bound.servers
    port = bound.port
  } catch (err) {
    if (err?.code === 'EADDRINUSE' && desiredPort) {
      throw new Error(`本地 ${desiredPort} 端口被占用，请关闭其他正在登录的 Codex / ChatGPT 客户端后重试`)
    }
    throw err
  }
  pending.set(connectionId, servers)

  const host = desiredPort ? 'localhost' : '127.0.0.1'
  redirectUri = `http://${host}:${port}${callbackPath}`

  const url = new URL(oauth.authorizationEndpoint)
  url.searchParams.set('client_id', resolvedClientId)
  url.searchParams.set('redirect_uri', redirectUri)
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('scope', (oauth.scopes || []).join(' '))
  url.searchParams.set('state', state)
  url.searchParams.set('code_challenge', challenge)
  url.searchParams.set('code_challenge_method', 'S256')
  for (const [key, value] of Object.entries(oauth.extraAuthParams || {})) url.searchParams.set(key, value)

  const codePromise = new Promise((resolve, reject) => {
    let settled = false
    finishCallback = (error, code) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      closeServers(servers)
      pending.delete(connectionId)
      if (error) reject(error)
      else resolve(code)
    }
    const timer = setTimeout(() => finishCallback(new Error('登录超时，请重试')), CALLBACK_TIMEOUT)
  })

  await shell.openExternal(url.toString())
  const code = await codePromise

  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    client_id: resolvedClientId,
    redirect_uri: redirectUri,
    code_verifier: verifier
  })
  if (clientSecret) body.set('client_secret', clientSecret)
  const response = await appFetch(oauth.tokenEndpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
    body
  })
  if (!response.ok) {
    const errText = await response.text().catch(() => '')
    throw new Error(`换取授权失败（HTTP ${response.status}）${errText ? `：${errText.slice(0, 200)}` : ''}`)
  }
  const data = await response.json()
  if (!data.access_token) throw new Error('授权响应缺少 access_token')

  const meta = extractOpenAIMeta(data)
  await saveToken(connectionId, {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    idToken: data.id_token,
    accountId: meta.accountId,
    account: meta.account,
    expiresAt: data.expires_in ? Date.now() + data.expires_in * 1000 : meta.exp,
    tokenEndpoint: oauth.tokenEndpoint,
    revokeEndpoint: oauth.revokeEndpoint,
    clientId: resolvedClientId,
    clientSecret
  })
  return {
    ok: true,
    message: meta.account ? `已登录 ${meta.account}` : '授权成功'
  }
}

async function getFreshToken (id) {
  const token = await getToken(id)
  if (!token) throw new Error('该服务尚未登录')
  if (!token.expiresAt || token.expiresAt - 60000 > Date.now()) return token
  if (!token.refreshToken) throw new Error('授权已过期，请重新登录')

  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: token.refreshToken,
    client_id: token.clientId
  })
  if (token.clientSecret) body.set('client_secret', token.clientSecret)
  const response = await appFetch(token.tokenEndpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
    body
  })
  if (!response.ok) throw new Error('授权刷新失败，请重新登录')
  const data = await response.json()
  const meta = extractOpenAIMeta(data)
  const next = {
    ...token,
    accessToken: data.access_token,
    refreshToken: data.refresh_token || token.refreshToken,
    idToken: data.id_token || token.idToken,
    accountId: meta.accountId || token.accountId,
    account: meta.account || token.account,
    expiresAt: data.expires_in ? Date.now() + data.expires_in * 1000 : (meta.exp || token.expiresAt)
  }
  await saveToken(id, next)
  return next
}

async function getAccessToken (id) {
  const token = await getFreshToken(id)
  return token.accessToken
}

async function getAuth (route) {
  const token = await getFreshToken(route.connectionId)
  const headers = { authorization: `Bearer ${token.accessToken}` }
  if (route.projectId) headers['x-goog-user-project'] = route.projectId
  if (CHATGPT_CODEX.test(route.baseUrl || '') || token.accountId) {
    const accountId = token.accountId || extractOpenAIMeta({ id_token: token.idToken, access_token: token.accessToken }).accountId
    const agent = `codex-tui/${CODEX_VERSION}`
    if (accountId) headers['chatgpt-account-id'] = accountId
    headers.originator = 'codex_cli_rs'
    headers.version = CODEX_VERSION
    headers['user-agent'] = `${agent} (${process.platform === 'win32' ? 'Windows' : process.platform} ${os.release()}; ${process.arch === 'x64' ? 'x86_64' : process.arch}) codex_cli_rs/${CODEX_VERSION}`
    headers['OpenAI-Beta'] = 'responses=experimental'
  }
  return { credential: token.accessToken, headers }
}

async function signout (id) {
  const token = await getToken(id)
  if (token?.revokeEndpoint && token.accessToken) {
    try {
      await appFetch(token.revokeEndpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ token: token.accessToken })
      })
    } catch {
      // revocation is best-effort; local token is removed regardless
    }
  }
  await store.clearSecret(tokenKey(id))
}

function setClientSecret (id, secret) {
  return store.setSecret(clientKey(id), secret)
}

async function hasClientSecret (id) {
  return Boolean(await store.getSecret(clientKey(id)))
}

async function getClientSecret (id) {
  return store.getSecret(clientKey(id))
}

module.exports = {
  begin, getAccessToken, getAuth, signout, status, setClientSecret, hasClientSecret, getClientSecret
}
