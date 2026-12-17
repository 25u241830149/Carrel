import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { parseAnswerMulti, stripInlineMarkers } from '../src/lib/verify.ts'
import { renderAnswer } from '../src/lib/markdown.ts'
import { buildAnswerCaptureMarkdown } from '../src/notes/capture.ts'

const require = createRequire(import.meta.url)
const { createStudyTools } = require('../electron/studyTools.cjs')

const multiDocs = [
  {
    docKey: 'D1',
    fileId: 'file-1',
    pages: [
      '第一讲导论：人机交互关注人与计算机系统之间的交互设计与评估方法。',
      '诺曼提出行动的七个阶段，包含执行鸿沟与评估鸿沟。'
    ]
  },
  {
    docKey: 'D2',
    fileId: 'file-2',
    pages: [
      '第二讲原则：尼尔森提出十条启发式可用性原则用于专家走查。',
      '高效率指熟练用户到达学习曲线平坦阶段时的稳定绩效水平。'
    ]
  }
]

const manifest = [
  { docKey: 'D1', fileId: 'file-1', fileName: '第1讲_导论.pdf' },
  { docKey: 'D2', fileId: 'file-2', fileName: '第2讲_原则.pdf' }
]

test('parseAnswerMulti verifies multi-doc D1/D2 citations and supports cross-doc fallback', () => {
  const raw = [
    '行动七阶段区分了执行鸿沟与评估鸿沟 [[D1:p2]]，而高效率衡量熟练后的稳定绩效 [[D2:p2]]。',
    '',
    '@cite D1:2 | 诺曼提出行动的七个阶段，包含执行鸿沟与评估鸿沟',
    '@cite D2:2 | 高效率指熟练用户到达学习曲线平坦阶段时的稳定绩效水平',
    // Wrong docKey D1 for a quote that actually lives in D2 page 1 -> auto-corrected.
    '@cite D1:1 | 尼尔森提出十条启发式可用性原则用于专家走查'
  ].join('\n')

  const parsed = parseAnswerMulti(raw, multiDocs, 'file-1')
  assert.equal(parsed.citations.length, 3)

  assert.equal(parsed.citations[0].fileId, 'file-1')
  assert.equal(parsed.citations[0].docKey, 'D1')
  assert.equal(parsed.citations[0].page, 2)
  assert.equal(parsed.citations[0].corrected, false)

  assert.equal(parsed.citations[1].fileId, 'file-2')
  assert.equal(parsed.citations[1].docKey, 'D2')
  assert.equal(parsed.citations[1].page, 2)
  assert.equal(parsed.citations[1].corrected, false)

  assert.equal(parsed.citations[2].fileId, 'file-2')
  assert.equal(parsed.citations[2].docKey, 'D2')
  assert.equal(parsed.citations[2].page, 1)
  assert.equal(parsed.citations[2].corrected, true)

  assert.equal(stripInlineMarkers('结论 [[D2:p2]] 与 [[p1]]'), '结论  与 ')
})

test('renderAnswer renders multi-doc chips with data-doc, data-file-id and short doc name', () => {
  const raw = '高效率定义见 [[D2:p2]]。\n@cite D2:2 | 高效率指熟练用户到达学习曲线平坦阶段时的稳定绩效水平'
  const parsed = parseAnswerMulti(raw, multiDocs, 'file-1')
  const html = renderAnswer(parsed.content, parsed.citations, manifest)
  assert.ok(html.includes('data-doc="D2"'))
  assert.ok(html.includes('data-file-id="file-2"'))
  assert.ok(html.includes('data-page="2"'))
  assert.ok(html.includes('第2讲_原则 · 第 2 页'))
})

test('buildAnswerCaptureMarkdown converts multi-doc [[D2:p2]] markers in-place to distinct csref placeholders', () => {
  const markdown = buildAnswerCaptureMarkdown({
    content: '鸿沟理论 [[D1:p2]] 与高效率 [[D2:p2]]。',
    candidates: [
      { resourceId: 'res-conv', selector: { type: 'message', messageId: 'm1' }, relation: 'derived_from', selected: true },
      { resourceId: 'res-f1', selector: { type: 'document-text', page: 2, quote: { exact: '执行鸿沟' } }, relation: 'derived_from', selected: true },
      { resourceId: 'res-f2', selector: { type: 'document-text', page: 2, quote: { exact: '高效率' } }, relation: 'derived_from', selected: true }
    ],
    resourceTitles: {
      'res-f1': '第1讲_导论.pdf',
      'res-f2': '第2讲_原则.pdf'
    },
    docKeyToResourceId: {
      D1: 'res-f1',
      D2: 'res-f2'
    }
  })

  assert.ok(markdown.includes('[第1讲_导论 · 第 2 页](csref:NEW2)'))
  assert.ok(markdown.includes('[第2讲_原则 · 第 2 页](csref:NEW3)'))
  assert.ok(!markdown.includes('来源：'))
})

test('studyTools enforces strict whitelist isolation, searches docs/notes, and bounds page reads', () => {
  const textById = new Map([
    ['file-1', multiDocs[0].pages],
    ['file-2', [...multiDocs[1].pages, '第3页', '第4页', '超长页：' + 'A'.repeat(4000)]],
    ['secret-file', ['机密内容：绝不应被未授权会话读取']]
  ])
  const tools = createStudyTools(
    {
      docs: [
        { docKey: 'D1', fileId: 'file-1', name: '第1讲_导论.pdf', pageCount: 2 },
        { docKey: 'D2', fileId: 'file-2', name: '第2讲_原则.pdf', pageCount: 5 }
      ],
      notes: [{ id: 'n1', title: '交互笔记', body: '评估鸿沟指用户判断系统状态的困难程度。' }]
    },
    (id) => textById.get(id) ?? null
  )

  // Search hits both whitelisted document and scoped note, never touches secret-file.
  const search = tools.searchCourseMaterials({ query: '评估鸿沟' })
  assert.equal(search.ok, true)
  assert.ok(search.matches.some((m) => m.kind === 'document' && m.docKey === 'D1' && m.page === 2))
  assert.ok(search.matches.some((m) => m.kind === 'note' && m.title === '交互笔记'))

  const secretSearch = tools.searchCourseMaterials({ query: '机密内容' })
  assert.equal(secretSearch.matches.length, 0)

  // Unknown docKey rejected cleanly.
  const badRead = tools.readDocumentPage({ docKey: 'D9', page: 1 })
  assert.equal(badRead.ok, false)

  // Span clamped to max 3 pages and huge page truncated safely.
  const read = tools.readDocumentPage({ docKey: 'D2', page: 3, span: 10 })
  assert.equal(read.ok, true)
  assert.equal(read.pages.length, 3)
  assert.equal(read.startPage, 3)
  assert.equal(read.endPage, 5)
  assert.ok(read.pages[2].text.includes('本页过长已截断'))
})
