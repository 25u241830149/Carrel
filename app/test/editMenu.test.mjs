import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { installEditMenu } from '../electron/editMenu.cjs'

function setup () {
  const win = new EventEmitter()
  const ipc = new EventEmitter()
  const contents = new EventEmitter()
  const actions = []
  let request
  contents.send = (channel, data) => {
    assert.equal(channel, 'edit:menu')
    request = data
  }
  for (const op of ['cut', 'copy', 'paste', 'selectAll']) contents[op] = () => actions.push(op)
  win.isFocused = () => true
  win.webContents = contents
  installEditMenu(win, ipc)
  function open (isEditable, editFlags) {
    contents.emit('context-menu', { preventDefault () {} }, { x: 10, y: 20, isEditable, editFlags })
    return request
  }
  const choose = (id, action, sender = contents) => ipc.emit('edit:choose', { sender }, id, action)
  return { win, ipc, open, choose, actions }
}

test('edit actions follow the current selection and editable state', () => {
  const { open, choose, actions } = setup()
  const flags = { canCopy: true, canPaste: true, canCut: true, canSelectAll: true }
  assert.deepEqual(open(false, {}).commands, [])
  const text = open(false, flags)
  assert.deepEqual(text.commands, ['copy'])
  choose(text.id, 'paste')
  assert.deepEqual(actions, [])
  assert.deepEqual(open(true, flags).commands, ['copy', 'cut', 'paste', 'selectAll'])
  assert.deepEqual(open(true, { canSelectAll: true }).commands, ['selectAll'])
})

test('only one choice from the latest edit menu in its original window is accepted', () => {
  const { win, ipc, open, choose, actions } = setup()
  const menu = () => open(true, { canCut: true, canSelectAll: true }).id
  const old = menu()
  const current = menu()
  choose(old, 'cut')
  choose(current, 'cut', {})
  choose(current, 'selectAll')
  choose(current, 'cut')
  const cancelled = menu()
  choose(cancelled, null)
  choose(cancelled, 'cut')
  const blurred = menu()
  win.emit('blur')
  choose(blurred, 'cut')
  const previousPage = menu()
  win.webContents.emit('did-start-loading')
  choose(previousPage, 'cut')
  assert.deepEqual(actions, ['selectAll'])
  win.emit('closed')
  assert.equal(ipc.listenerCount('edit:choose'), 0)
})
