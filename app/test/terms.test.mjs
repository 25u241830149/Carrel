import test from 'node:test'
import assert from 'node:assert/strict'
import { currentTerm, groupCoursesByTerm, sortTermKey, termOptions } from '../src/lib/terms.ts'

test('currentTerm switches to fall from August onwards', () => {
  assert.equal(currentTerm(new Date('2026-03-10')), '2026 春')
  assert.equal(currentTerm(new Date('2026-07-31')), '2026 春')
  assert.equal(currentTerm(new Date('2026-08-01')), '2026 秋')
  assert.equal(currentTerm(new Date('2026-12-22')), '2026 秋')
})

test('termOptions returns current and past terms descending and preserves custom values', () => {
  const fallOpts = termOptions(['2026 秋', '2021 暑期班', ''], new Date('2026-12-22'))
  assert.equal(fallOpts[0], '2026 秋')
  assert.equal(fallOpts[1], '2026 春')
  assert.ok(!fallOpts.includes('2027 春'))
  assert.ok(!fallOpts.includes('2027 秋'))
  assert.ok(fallOpts.includes('2022 春'))
  assert.equal(fallOpts.filter((item) => item === '2026 秋').length, 1)
  assert.ok(fallOpts.includes('2021 暑期班'))
  assert.ok(!fallOpts.includes(''))

  const springOpts = termOptions([], new Date('2026-03-10'))
  assert.equal(springOpts[0], '2026 春')
  assert.equal(springOpts[1], '2025 秋')
  assert.ok(!springOpts.includes('2026 秋'))
})

test('groupCoursesByTerm sorts newest term first and puts empty terms last', () => {
  assert.ok(sortTermKey('2026 秋') > sortTermKey('2026 春'))
  assert.ok(sortTermKey('2026 春') > sortTermKey('2025 秋'))
  assert.ok(sortTermKey('2025 秋') > sortTermKey('自定义'))
  assert.ok(sortTermKey('自定义') > sortTermKey(undefined))

  const groups = groupCoursesByTerm([
    { name: '无学期课' },
    { name: '旧课', term: '2025 春' },
    { name: 'HCI', term: '2026 秋' },
    { name: 'C++', term: '2026 秋' },
    { name: '春课', term: '2026 春' }
  ])

  assert.deepEqual(
    groups.map((g) => [g.label, g.items.map((c) => c.name)]),
    [
      ['2026 秋', ['HCI', 'C++']],
      ['2026 春', ['春课']],
      ['2025 春', ['旧课']],
      ['未设置学期', ['无学期课']]
    ]
  )
})
