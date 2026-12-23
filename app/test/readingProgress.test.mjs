import { test } from 'node:test'
import assert from 'node:assert/strict'
import { flowRatio, readingProgress, scrollPosition } from '../src/reader/readingProgress.ts'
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
  assert.deepEqual(readingProgress(md, 1, saved), { label: 'Markdown · 连续阅读', percent: 0, text: '0%' })
  assert.equal(readingProgress(md, 1, progressAt(0.432)).percent, 43)
  assert.equal(readingProgress(md, 1, progressAt(0.999)).percent, 99)
  assert.equal(readingProgress(md, 1, progressAt(1)).percent, 100)
  assert.equal(readingProgress(md, 1, progressAt(0)).percent, 0)
})

test('flow positions survive serialization, page-one fallback, zoom and a temporary non-scrolling view', () => {
  const snapshot = JSON.parse(JSON.stringify(progressAt(0.56, true)))
  const resumed = resumeReading(snapshot, { resourceId: 'md', page: 1, pageCount: 1, zoom: 1 })
  assert.deepEqual(resumed.location, { kind: 'flow', scrollRatio: 0.56, fitsViewport: true })
  assert.deepEqual(readingProgress(md, 1, resumed), { label: 'Markdown · 单页文档', percent: 100, text: '全文可见' })
  const expanded = patchReadingState(resumed, { zoom: 1.6, location: { fitsViewport: false } })
  assert.equal(readingProgress(md, 1, expanded).percent, 56)
  assert.equal(readingProgress({ ...md, ext: '.txt' }, 1, expanded).label, 'TXT · 连续阅读')
  assert.equal(resumeReading(snapshot, { resourceId: 'other', pageCount: 1, zoom: 1 }).location.scrollRatio, undefined)
  assert.equal(progressAt(Infinity).location.scrollRatio, undefined)
  assert.equal(progressAt(4).location.scrollRatio, 1)
})

test('only documents with valid pagination show a page-based progress bar', () => {
  const pdf = { kind: 'pdf', ext: '.pdf', pageCount: 38 }
  assert.deepEqual(readingProgress(pdf, 12), { label: 'PDF · 第 12 / 38 页', percent: 32, text: '32%' })
  assert.equal(readingProgress(pdf, 99).percent, 100)
  assert.equal(readingProgress({ ...pdf, pageCount: 1 }, 1).percent, 0)
  for (const kind of ['other', 'docx', 'pptx']) {
    assert.equal(readingProgress({ ...pdf, kind }, 1).percent, null)
  }
  for (const kind of ['docx', 'pptx']) {
    const file = { ...pdf, kind, hash: 'v1', pdfPreview: { path: 'file.pdf', sourceHash: 'v1' } }
    assert.equal(readingProgress(file, 12).percent, 32)
    assert.equal(readingProgress({ ...file, hash: 'v2' }, 12).percent, null)
  }
})

const view = { clientWidth: 400, clientHeight: 500, scrollWidth: 400, scrollHeight: 500, scrollLeft: 0, scrollTop: 0 }

test('one-page documents distinguish full visibility from reaching the bottom', () => {
  const pdf = { kind: 'pdf', ext: 'pdf', pageCount: 1 }
  const docx = { ...pdf, kind: 'docx', ext: 'docx', hash: 'a', pdfPreview: { path: 'a.pdf', sourceHash: 'a' } }
  for (const file of [pdf, docx]) {
    const inView = patchReadingState(saved, { location: scrollPosition(view) })
    const resumed = resumeReading(inView, { resourceId: 'md', page: 1, pageCount: 1, zoom: 1 })
    assert.deepEqual(readingProgress(file, 1, resumed), {
      label: file.ext.toUpperCase() + ' · 第 1 / 1 页', percent: 100, text: '全文可见'
    })
    const halfway = patchReadingState(resumed, { location: scrollPosition({ ...view, scrollHeight: 800, scrollTop: 150 }) })
    assert.equal(readingProgress(file, 1, halfway).text, '50%')
    const end = patchReadingState(halfway, { location: scrollPosition({ ...view, scrollHeight: 800, scrollTop: 300 }) })
    assert.equal(readingProgress(file, 1, end).text, '100%')
    assert.equal(readingProgress({ ...file, pageCount: 4 }, 1, resumed).text, '25%')
  }
})

test('wide images and PDFs use horizontal progress only when vertical scrolling is unavailable', () => {
  const image = { kind: 'image', ext: '.png', pageCount: 0 }
  const wide = { ...view, scrollWidth: 800, scrollLeft: 160 }
  const position = scrollPosition(wide)
  assert.equal(position.fitsViewport, false)
  assert.equal(position.scrollRatio, undefined)
  const panned = patchReadingState(progressAt(0.75), { location: position })
  assert.deepEqual(readingProgress(image, 1, panned), { label: 'PNG · 单张图片', percent: 40, text: '40%' })
  const fitted = patchReadingState(panned, { location: scrollPosition(view) })
  assert.equal(fitted.location.scrollLeftRatio, 0.4)
  assert.deepEqual(readingProgress(image, 1, fitted), { label: 'PNG · 单张图片', percent: 100, text: '完整可见' })
  const tall = patchReadingState(fitted, { location: scrollPosition({ ...wide, scrollHeight: 900, scrollTop: 280 }) })
  assert.equal(readingProgress(image, 1, tall).text, '70%')
  const pdf = { kind: 'pdf', ext: '.pdf', pageCount: 1 }
  assert.equal(readingProgress(pdf, 1, patchReadingState(saved, { location: position })).text, '40%')
})
