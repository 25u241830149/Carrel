'use strict'
// Uses Electron's Chromium network stack (`net.fetch`) in the main process so
// outbound AI, OAuth, and catalog requests automatically respect the OS system
// proxy (PAC / Clash / v2ray) and system TLS trust store, while falling back
// to global fetch in plain Node unit tests.

let electronNet = null
try {
  const electron = require('electron')
  if (electron?.net && typeof electron.net.fetch === 'function') {
    electronNet = electron.net
  }
} catch {
  // Running outside Electron (e.g. `node --test`).
}

function normalizeInit (init) {
  if (!init) return undefined
  const next = { ...init }
  if (next.headers instanceof Headers) {
    const plain = {}
    next.headers.forEach((value, key) => { plain[key] = value })
    next.headers = plain
  }
  if (next.body instanceof URLSearchParams) {
    next.body = next.body.toString()
  }
  return next
}

function appFetch (input, init) {
  const target = input instanceof URL ? input.toString() : input
  const options = normalizeInit(init)
  if (electronNet) return electronNet.fetch(target, options)
  return globalThis.fetch(target, options)
}

module.exports = { appFetch }
