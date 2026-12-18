import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { createRequire } from 'node:module'
import { setImmediate as nextTurn } from 'node:timers/promises'
import { createStateSaver } from '../src/lib/stateSaver.ts'
import { createNoteSessionManager } from '../src/notes/session.ts'
import { installCloseGuard } from '../electron/closeGuard.cjs'

const require = createRequire(import.meta.url)

test('state writes report disk and rename errors while keeping later writes in order', async (t) => {
  // No user profile or real file operations.
  const electron = require.resolve('electron')
  const previous = require.cache[electron]
  require.cache[electron] = { exports: { app: { getPath: () => 'fake-data' } } }
  t.after(() => {
    delete require.cache[require.resolve('../electron/store.cjs')]
    if (previous) require.cache[electron] = previous
    else delete require.cache[electron]
  })
  const { saveState } = require('../electron/store.cjs')
  const fs = require('node:fs/promises')
  const writes = []
  const errors = t.mock.method(console, 'error', () => {})
  t.mock.method(fs, 'writeFile', async (_path, data) => {
    writes.push(JSON.parse(data).id)
    if (writes.length === 1) throw new Error('ENOSPC')
  })
  t.mock.method(fs, 'rename', async () => {
    if (writes.length === 2) throw new Error('EACCES')
    writes.push('renamed')
  })
  const first = saveState({ id: 1 })
  const second = saveState({ id: 2 })
  const third = saveState({ id: 3 })
  await assert.rejects(first, /ENOSPC/)
  await assert.rejects(second, /EACCES/)
  await third
  assert.deepEqual(writes, [1, 2, 3, 'renamed'])
  assert.equal(errors.mock.callCount(), 2)
})

function setupSaver (t) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const writes = []
  const statuses = []
  const positions = {}
  const sessions = createNoteSessionManager({
    persist: (id, position) => {
      positions[id] = position.selection.from
      saver.persist()
    }
  })
  const saver = createStateSaver({
    write: () => new Promise((resolve, reject) => writes.push({ resolve, reject, positions: { ...positions } })),
    status: (status) => statuses.push(status),
    collectPending: () => sessions.flushPending()
  })
  return { ...saver, writes, statuses, sessions }
}

test('an older success cannot mask a failed autosave and manual retry can recover', async (t) => {
  const { persist, flush, writes, statuses } = setupSaver(t)
  persist()
  t.mock.timers.tick(350)
  persist(true)
  writes[0].resolve()
  await nextTurn()
  assert.deepEqual(statuses, ['saving'])
  t.mock.timers.tick(350)
  writes[1].reject(new Error('ENOSPC'))
  await nextTurn()
  assert.equal(statuses.at(-1), 'error')
  const retry = flush()
  writes[2].resolve()
  assert.equal(await retry, true)
  assert.equal(statuses.at(-1), 'saved')
})

test('close waits for edits and pending positions from all notes, including edits during a save', async (t) => {
  const { sessions, persist, flush, writes, statuses } = setupSaver(t)
  for (const id of ['a', 'b']) {
    sessions.ensure(id, 'hello')
    sessions.setSelection(id, 1, 1)
  }
  persist()
  const closing = flush()
  assert.equal(closing, flush())
  assert.deepEqual(writes[0].positions, { a: 1, b: 1 })
  sessions.setSelection('b', 4, 4)
  writes[0].resolve()
  await nextTurn()
  assert.deepEqual(writes[1].positions, { a: 1, b: 4 })
  assert.ok(!statuses.includes('saved'))
  persist()
  writes[1].resolve()
  await nextTurn()
  writes[2].reject(new Error('ENOSPC'))
  assert.equal(await closing, false)
  assert.equal(statuses.at(-1), 'error')
  t.mock.timers.tick(2000)
  assert.equal(writes.length, 3)
})

function setupWindow (t) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const ipc = new EventEmitter()
  const win = new EventEmitter()
  const requests = []
  const prompts = []
  let closed = false
  win.webContents = { send: (channel, id) => requests.push({ channel, id }) }
  win.isDestroyed = () => closed
  win.close = () => {
    let prevented = false
    win.emit('close', { preventDefault: () => { prevented = true } })
    if (!prevented) {
      closed = true
      win.emit('closed')
    }
  }
  const reply = (id, saved, sender = win.webContents) => ipc.emit('app:flushed', { sender }, id, saved)
  const dialog = {
    showMessageBox: (_, options) => new Promise((resolve) => {
      prompts.push({ options, answer: (response) => resolve({ response }) })
    })
  }
  installCloseGuard(win, ipc, dialog)
  return { win, reply, requests, prompts, ipc }
}

test('slow save skips the old 400 ms forced exit and accepts only the matching acknowledgement', (t) => {
  const { win, reply, requests, prompts, ipc } = setupWindow(t)
  reply(1, true)
  win.close()
  win.close()
  t.mock.timers.tick(1500)
  assert.deepEqual(requests, [{ channel: 'app:flush', id: 1 }])
  reply(1, true, {})
  reply(99, true)
  assert.equal(win.isDestroyed(), false)
  reply(1, true)
  assert.equal(win.isDestroyed(), true)
  assert.equal(ipc.listenerCount('app:flushed'), 0)
  t.mock.timers.tick(60000)
  assert.equal(prompts.length, 0)
})

test('failure offers retry or return to editing and ignores stale success on retry', async (t) => {
  const { win, reply, requests, prompts } = setupWindow(t)
  win.close()
  reply(1, false)
  win.close()
  assert.equal(requests.length, 1)
  assert.equal(prompts[0].options.cancelId, 1)
  prompts[0].answer(1)
  await nextTurn()
  reply(1, true)
  assert.equal(win.isDestroyed(), false)
  win.close()
  reply(2, false)
  prompts[1].answer(0)
  await nextTurn()
  assert.equal(requests.length, 3)
  reply(2, true)
  assert.equal(win.isDestroyed(), false)
  reply(3, true)
  assert.equal(win.isDestroyed(), true)
})

test('timeout never forces exit and discarding changes requires an explicit choice', async (t) => {
  const { win, reply, prompts } = setupWindow(t)
  win.close()
  t.mock.timers.tick(60000)
  reply(1, true)
  assert.equal(win.isDestroyed(), false)
  assert.match(prompts[0].options.message, /尚未收到/)
  assert.equal(prompts[0].options.buttons[2], '不保存并退出')
  prompts[0].answer(2)
  await nextTurn()
  assert.equal(win.isDestroyed(), true)
})
