import { test } from 'node:test'
import assert from 'node:assert/strict'
import { homeReading } from '../src/reader/homeReading.ts'
import { closeDocumentTab } from '../src/courses/documentTabs.ts'

const pdf = { id: 'slides', kind: 'pdf', lastOpenedAt: 5 }
const md = { id: 'notes', kind: 'md', lastOpenedAt: 10 }
const closed = { tabs: [], activeTab: null }

test('only an empty library has no reading card, even with a stale tab', () => {
  const stale = { tabs: ['gone'], activeTab: 'gone' }
  assert.equal(homeReading([], closed).file, undefined)
  assert.equal(homeReading([], stale).file, undefined)
  const result = homeReading([pdf, md], stale)
  assert.equal(result.file, md)
  assert.equal(result.action, '重新打开')
})

test('an active tab takes priority until the last tab closes, without reopening it automatically', () => {
  const workspace = { tabs: [pdf.id, md.id], activeTab: md.id, pages: { slides: 4 } }
  const one = closeDocumentTab(workspace, [], md.id)
  const current = homeReading([pdf, md], one)
  assert.equal(current.file, pdf)
  assert.equal(current.action, '继续阅读')
  const none = closeDocumentTab(one, [], pdf.id)
  const latest = homeReading([pdf, md], none)
  assert.equal(latest.file, md)
  assert.equal(latest.action, '重新打开')
  assert.deepEqual(none.tabs, [])
  assert.equal(none.activeTab, null)
  assert.deepEqual(none.pages, { slides: 4 })
})

test('a missing file stays visible with a retry action for open and closed tabs', () => {
  const missing = { ...md, missing: true }
  for (const workspace of [closed, { tabs: [md.id], activeTab: md.id }]) {
    const result = homeReading([pdf, missing], workspace)
    assert.equal(result.file, missing)
    assert.equal(result.action, '重试')
  }
  const active = homeReading([{ ...pdf, missing: true }, md], { tabs: [pdf.id], activeTab: pdf.id })
  assert.equal(active.file.id, pdf.id)
  assert.equal(active.action, '重试')
})

test('image viewing and the five recent files keep their original behavior', () => {
  const image = { id: 'picture', kind: 'image', lastOpenedAt: 8 }
  const files = [pdf, image, md, ...[1, 2, 3, 4].map(n => ({ id: String(n), lastOpenedAt: n }))]
  const result = homeReading(files, { tabs: [image.id], activeTab: image.id })
  assert.equal(result.action, '继续查看')
  assert.deepEqual(result.recentFiles.map(f => f.id), ['notes', 'picture', 'slides', '4', '3'])
  assert.equal(files[0], pdf)
})
