import test from 'node:test'
import assert from 'node:assert/strict'
import {
  academicYearOptions,
  currentAcademicTerm,
  currentTerm,
  groupCoursesByTerm,
  sortTermKey
} from '../src/lib/terms.ts'

test('currentAcademicTerm maps calendar months to academic year and season', () => {
  assert.deepEqual(currentAcademicTerm(new Date('2026-12-22')), { academicYear: '2026-2027', season: '秋' })
  assert.deepEqual(currentAcademicTerm(new Date('2027-01-15')), { academicYear: '2026-2027', season: '秋' })
  assert.deepEqual(currentAcademicTerm(new Date('2026-03-10')), { academicYear: '2025-2026', season: '春' })
  assert.equal(currentTerm(new Date('2026-12-22')), '2026-2027 秋')
})

test('academicYearOptions spans past and future academic years descending', () => {
  const opts = academicYearOptions(new Date('2026-12-22'))
  assert.equal(opts[0], '2028-2029')
  assert.equal(opts[2], '2026-2027')
  assert.equal(opts[opts.length - 1], '2022-2023')
})

test('groupCoursesByTerm orders academic-year and legacy terms newest first', () => {
  assert.ok(sortTermKey('2026-2027 春') > sortTermKey('2026-2027 秋'))
  assert.ok(sortTermKey('2026-2027 秋') > sortTermKey('2025-2026 春'))
  assert.ok(sortTermKey('2025-2026 春') > sortTermKey('2025-2026 秋'))
  assert.equal(sortTermKey('2026-2027 秋'), sortTermKey('2026 秋'))
  assert.equal(sortTermKey('2025-2026 春'), sortTermKey('2026 春'))

  const groups = groupCoursesByTerm([
    { name: '无学期课' },
    { name: '旧课', term: '2025-2026 秋' },
    { name: '下学期课', term: '2026-2027 春' },
    { name: 'HCI', term: '2026-2027 秋' },
    { name: 'C++', term: '2026-2027 秋' },
    { name: '春课', term: '2025-2026 春' }
  ])

  assert.deepEqual(
    groups.map((g) => [g.label, g.items.map((c) => c.name)]),
    [
      ['2026-2027 春', ['下学期课']],
      ['2026-2027 秋', ['HCI', 'C++']],
      ['2025-2026 春', ['春课']],
      ['2025-2026 秋', ['旧课']],
      ['未设置学期', ['无学期课']]
    ]
  )
})
