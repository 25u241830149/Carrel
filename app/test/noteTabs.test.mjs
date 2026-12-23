import test from 'node:test'
import assert from 'node:assert/strict'
import { closeNoteTab, openNoteTab, restoreNoteTabs } from '../src/notes/tabs.ts'

const notes = ['a', 'b', 'c'].map(id => ({ id }))
const empty = { noteTabs: [], activeNoteId: null }

test('closing another tab preserves the editor, closing the current one selects the last used open note', () => {
  const tabs = { noteTabs: ['a', 'b', 'c'], activeNoteId: 'c' }
  const selected = openNoteTab(tabs, 'b')
  assert.deepEqual(closeNoteTab(selected, 'a'), { noteTabs: ['c', 'b'], activeNoteId: 'b' })
  assert.deepEqual(closeNoteTab(selected, 'b'), { noteTabs: ['a', 'c'], activeNoteId: 'c' })
})

test('closing the last tab leaves the editor empty across reloads until a note is opened', () => {
  const closed = closeNoteTab(openNoteTab(empty, 'b'), 'b')
  assert.deepEqual(closed, empty)
  assert.deepEqual(restoreNoteTabs(closed, notes), empty)
  assert.deepEqual(openNoteTab(closed, 'a'), { noteTabs: ['a'], activeNoteId: 'a' })
})

test('old selections and removed notes cannot bring closed tabs back', () => {
  assert.deepEqual(restoreNoteTabs({ noteTabs: [], activeNoteId: 'a' }, notes), empty)
  assert.deepEqual(restoreNoteTabs({ noteTabs: ['gone'], activeNoteId: 'gone' }, notes), empty)
  assert.deepEqual(restoreNoteTabs({ noteTabs: ['a', 'b', 'gone'], activeNoteId: 'c' }, notes),
    { noteTabs: ['a', 'b'], activeNoteId: 'b' })
})

test('workspaces predating tabs initialize at most five tabs including the current note', () => {
  const all = [...notes, { id: 'd' }, { id: 'e' }, { id: 'f' }]
  assert.deepEqual(restoreNoteTabs({ activeNoteId: null }, []), empty)
  assert.deepEqual(restoreNoteTabs({ activeNoteId: null }, notes), { noteTabs: ['a', 'b', 'c'], activeNoteId: 'a' })
  const legacy = restoreNoteTabs({ activeNoteId: 'f' }, all)
  assert.equal(legacy.activeNoteId, 'f')
  assert.ok(legacy.noteTabs.includes('f'))
  assert.equal(legacy.noteTabs.length, 5)
})

test('reopening a tab updates recency without duplicating it or evicting it first', () => {
  const tabs = ['a', 'b', 'c', 'd', 'e', 'a', 'f'].reduce(openNoteTab, empty)
  assert.deepEqual(tabs.noteTabs, ['c', 'd', 'e', 'a', 'f'])
  assert.equal(closeNoteTab(tabs, 'f').activeNoteId, 'a')
})
