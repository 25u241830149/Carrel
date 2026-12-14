import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildHciDemoMindMap,
  buildHciDemoQuiz,
  extractJsonBlock,
  gradeDemoSubjectiveAnswer,
  mindMapBranchToMarkdown,
  parseMindMapResponse,
  parseQuizResponse
} from '../src/studio/engine.ts'

let seq = 0
const nextId = () => `id_${++seq}`

const sampleSources = {
  files: [
    { id: 'f1', name: '第04讲_可用性启发式评估.pdf', pages: ['识别而非回忆降低短期记忆负担'] },
    { id: 'f2', name: '实验02_可用性测试与SUS量表.md', pages: ['SUS = 2.5 × sum'] }
  ],
  notes: [
    { id: 'n1', title: '第四讲笔记', body: '启发式评估和放声思考配合使用' }
  ]
}

test('extractJsonBlock parses fenced JSON and raw JSON cleanly', () => {
  const fenced = '```json\n{"title":"测试","ok":true}\n```'
  assert.deepEqual(extractJsonBlock(fenced), { title: '测试', ok: true })
  const wrapped = '说明文字 {"score": 88} 结束'
  assert.deepEqual(extractJsonBlock(wrapped), { score: 88 })
})

test('HCI local demo generates choice, concept, and scenario questions with source refs and grading', () => {
  const quiz = buildHciDemoQuiz('c1', sampleSources, nextId)
  assert.equal(quiz.isDemo, true)
  assert.equal(quiz.questions.length, 6)
  const types = new Set(quiz.questions.map((q) => q.type))
  assert.deepEqual([...types].sort(), ['choice', 'concept', 'scenario'])
  assert.ok(quiz.questions.every((q) => q.source && q.keyPoints.length > 0))

  const conceptQ = quiz.questions.find((q) => q.type === 'concept')
  assert.ok(conceptQ)
  const good = gradeDemoSubjectiveAnswer(
    conceptQ,
    '启发式评估由3-5名评估者独立走查并评定严重度，能早期低成本发现显性缺陷，但不能替代真实用户测试，应先清障再用5人放声思考验证心智模型。'
  )
  assert.ok(good.score >= 75)
  assert.ok(good.matchedPoints.length >= 2)

  const weak = gradeDemoSubjectiveAnswer(conceptQ, '不知道')
  assert.equal(weak.verdict, 'review')
  assert.ok(weak.missedPoints.length >= 2)
})

test('HCI local demo mind map builds multi-branch tree and exports clean Markdown branch', () => {
  const map = buildHciDemoMindMap('c1', sampleSources, nextId)
  assert.equal(map.isDemo, true)
  assert.ok((map.root.children?.length ?? 0) >= 4)
  const md = mindMapBranchToMarkdown(map.root.children[0])
  assert.match(md, /^## \*\*启发式评估与十大原则\*\*/)
  assert.match(md, /- \*\*识别而非回忆\*\*/)
})

test('parseQuizResponse and parseMindMapResponse normalize LLM JSON outputs against sources', () => {
  const quizRaw = JSON.stringify({
    title: '自定义测试',
    questions: [
      {
        type: 'scenario',
        scenario: '学生切换课件后写错了笔记',
        prompt: '提出改版方案',
        referenceAnswer: '提供关联笔记切换提示',
        keyPoints: ['关联提示', '防错'],
        source: { kind: 'file', title: '第04讲', page: 2, quote: '防错设计' }
      }
    ]
  })
  const parsedQuiz = parseQuizResponse(quizRaw, sampleSources, nextId)
  assert.equal(parsedQuiz.questions.length, 1)
  assert.equal(parsedQuiz.questions[0].source?.id, 'f1')
  assert.equal(parsedQuiz.questions[0].source?.page, 2)

  const mapRaw = JSON.stringify({
    title: 'HCI 脉络',
    root: {
      label: '可用性工程',
      summary: '核心体系',
      children: [{ label: '启发式评估', source: { kind: 'note', title: '第四讲笔记' } }]
    }
  })
  const parsedMap = parseMindMapResponse(mapRaw, sampleSources, nextId)
  assert.equal(parsedMap.root.label, '可用性工程')
  assert.equal(parsedMap.root.children?.[0]?.source?.kind, 'note')
  assert.equal(parsedMap.root.children?.[0]?.source?.id, 'n1')
})
