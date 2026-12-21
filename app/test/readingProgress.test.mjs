import { test } from 'node:test'
import assert from 'node:assert/strict'
import { flowRatio, readingProgress } from '../src/reader/readingProgress.ts'
import { createReadingState, patchReadingState, resumeReading } from '../src/reader/readingState.ts'

const md = { kind: 'md', ext: '.md', pageCount: 1 }
const saved = createReadingState({ resourceId: 'md', page: 1, zoom: 1.25 })
const progressAt = (scrollRatio, fitsViewport = false) =>
  patchReadingState(saved, { location: { kind: 'flow', scrollRatio, fitsViewport } })

test('Markdown uses the current scroll position, including a return to the beginning', () => {
  assert.equal(flowRatio(0, 0), null)
  assert.equal(flowRatio(0, 700), 0)
  assert.equal(flowRatio(325, 1000), 0.325)
  assert.equal(flowRatio(999.5, 1000), 1)
  assert.equal(flowRatio(-1, 700), 0)
  assert.equal(flowRatio(701, 700), 1)
  assert.deepEqual(readingProgress(md, 1, saved), { label: 'Markdown', percent: 0 })
  assert.equal(readingProgress(md, 1, progressAt(0.432)).percent, 43)
  assert.equal(readingProgress(md, 1, progressAt(0.999)).percent, 99)
  assert.equal(readingProgress(md, 1, progressAt(1)).percent, 100)
  assert.equal(readingProgress(md, 1, progressAt(0)).percent, 0)
})

test('flow positions survive serialization, page-one fallback, zoom and a temporary non-scrolling view', () => {
  const snapshot = JSON.parse(JSON.stringify(progressAt(0.56, true)))
  const resumed = resumeReading(snapshot, { resourceId: 'md', page: 1, pageCount: 1, zoom: 1 })
  assert.deepEqual(resumed.location, { kind: 'flow', scrollRatio: 0.56, fitsViewport: true })
  assert.equal(readingProgress(md, 1, resumed).percent, null)
  const expanded = patchReadingState(resumed, { zoom: 1.6, location: { fitsViewport: false } })
  assert.equal(readingProgress(md, 1, expanded).percent, 56)
  assert.equal(readingProgress({ ...md, ext: '.txt' }, 1, expanded).label, 'TXT')
  assert.equal(resumeReading(snapshot, { resourceId: 'other', pageCount: 1, zoom: 1 }).location.scrollRatio, undefined)
  assert.equal(progressAt(Infinity).location.scrollRatio, undefined)
  assert.equal(progressAt(4).location.scrollRatio, 1)
})

test('only documents with valid pagination show a page-based progress bar', () => {
  const pdf = { kind: 'pdf', ext: '.pdf', pageCount: 38 }
  assert.deepEqual(readingProgress(pdf, 12), { label: '第 12 页 / 共 38 页', percent: 32 })
  assert.equal(readingProgress(pdf, 99).percent, 100)
  assert.equal(readingProgress({ ...pdf, pageCount: 1 }, 1).percent, null)
  for (const kind of ['image', 'other', 'docx', 'pptx']) {
    assert.equal(readingProgress({ ...pdf, kind }, 1).percent, null)
  }
  for (const kind of ['docx', 'pptx']) {
    const file = { ...pdf, kind, hash: 'v1', pdfPreview: { path: 'file.pdf', sourceHash: 'v1' } }
    assert.equal(readingProgress(file, 12).percent, 32)
    assert.equal(readingProgress({ ...file, hash: 'v2' }, 12).percent, null)
  }
})
