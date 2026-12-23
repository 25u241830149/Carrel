import test from 'node:test'
import assert from 'node:assert/strict'
import { academicYearOptions, currentTerm, displayTerm, groupCourses, parseAcademicTerm } from '../src/courses/terms.ts'

test('the school calendar changes on February 1 and August 1, not on January 1', () => {
  assert.equal(currentTerm(new Date(2023, 11, 31)), '2023-2024 秋')
  assert.equal(currentTerm(new Date(2024, 0, 1)), '2023-2024 秋')
  assert.equal(currentTerm(new Date(2024, 0, 31)), '2023-2024 秋')
  assert.equal(currentTerm(new Date(2024, 1, 1)), '2023-2024 春')
  assert.equal(currentTerm(new Date(2024, 1, 29)), '2023-2024 春')
  assert.equal(currentTerm(new Date(2024, 6, 31)), '2023-2024 春')
  assert.equal(currentTerm(new Date(2024, 7, 1)), '2024-2025 秋')
})

test('academic years cover two future and four past years, preserving older choices when editing', () => {
  const date = new Date(2026, 0, 1)
  const years = academicYearOptions(date)
  assert.deepEqual(years, ['2027-2028', '2026-2027', '2025-2026', '2024-2025', '2023-2024', '2022-2023', '2021-2022'])
  assert.deepEqual(academicYearOptions(new Date(2026, 6, 31)), years)
  assert.equal(academicYearOptions(new Date(2026, 7, 1))[0], '2028-2029')
  assert.deepEqual(academicYearOptions(date, '2025-2026'), years)
  assert.deepEqual(academicYearOptions(date, '2018-2019'), [...years, '2018-2019'])
  assert.deepEqual(academicYearOptions(date, '2034-2035'), ['2034-2035', ...years])
})

test('each course belongs to one semester or the archive without reordering cards', () => {
  const courses = ['2025 春', '2026 秋', '2027 秋', '2026 春', '2027 春', '2026 秋', '', '暑校', '2026 秋']
    .map((term, id) => ({ term, id, archivedAt: id === 8 ? 42 : undefined }))
  const { semesters, archived } = groupCourses(courses, '2026-2027 秋')
  assert.deepEqual(semesters.map(({ key }) => key),
    ['2027-2028 秋', '2026-2027 春', '2026-2027 秋', '2025-2026 春', '2024-2025 春', 'other', 'unspecified'])
  assert.deepEqual(semesters.slice(-2).map(g => g.label), ['其他学期', '未指定学期'])
  assert.deepEqual(semesters.filter(g => g.defaultOpen).map(g => g.key), ['2026-2027 秋', 'unspecified'])
  assert.deepEqual(semesters[2].courses.map(c => c.id), [1, 5])
  assert.deepEqual(archived.courses, [courses[8]])
  assert.equal(archived.defaultOpen, false)
  assert.equal(semesters.flatMap(g => g.courses).length, courses.length - 1)
})

test('semester rollover leaves past courses active, and keeps the new term visible when empty', () => {
  const courses = [{ term: '2026 秋' }, { term: '2024 春', archivedAt: 1 }]
  const { semesters, archived } = groupCourses(courses, '2027 春')
  assert.deepEqual(semesters.map(g => g.key), ['2026-2027 春', '2026-2027 秋'])
  assert.deepEqual(semesters[0].courses, [])
  assert.deepEqual(semesters[1].courses, [courses[0]])
  assert.equal(archived.courses.length, 1)
})

test('academic-year and calendar-year spellings share one semester without rewriting saved terms', () => {
  const courses = ['2026 秋', '2026-2027 秋', '2026–2027 学年春季学期', '2027 春', '2025-2026 春']
    .map(term => ({ term }))
  const { semesters } = groupCourses(courses, '2026 秋')
  assert.deepEqual(semesters.map(g => [g.key, g.courses.map(c => c.term)]), [
    ['2026-2027 春', ['2026–2027 学年春季学期', '2027 春']],
    ['2026-2027 秋', ['2026 秋', '2026-2027 秋']],
    ['2025-2026 春', ['2025-2026 春']]
  ])
  assert.deepEqual(parseAcademicTerm('2026 春'), { academicYear: '2025-2026', season: '春' })
  assert.equal(parseAcademicTerm('大一暑期实训'), null)
  assert.equal(displayTerm('2025-2027 春'), '2025-2027 春')
  assert.equal(displayTerm('2026-2027'), '2026-2027')
})

test('legacy spellings share a group and display, without rewriting the original course', () => {
  for (const term of ['2026 秋', '2026秋季', '2026 年秋季学期', '２０２６年 秋', '2026秋学期', '2026 秋（本学期）']) {
    assert.equal(displayTerm(term), '2026-2027 秋')
  }
  const courses = [{ term: '2026年春季' }, { term: '2026 春' }, { term: '2020 秋' },
    { term: '大一暑期实训' }, { term: '未指定学期' }, {}, { term: '2026 春', archivedAt: 3 }]
  const original = structuredClone(courses)
  const { semesters, archived } = groupCourses(courses, '2026 春')
  assert.deepEqual(semesters.map(g => g.key), ['2025-2026 春', '2020-2021 秋', 'other', 'unspecified'])
  assert.deepEqual(semesters.map(g => g.courses.length), [2, 1, 1, 2])
  assert.equal(archived.courses.length, 1)
  assert.equal(displayTerm('2025-2026 学年'), '2025-2026 学年')
  assert.equal(displayTerm('大一暑期实训'), '大一暑期实训')
  assert.equal(displayTerm('  '), '')
  assert.equal(displayTerm(undefined), '')
  assert.deepEqual(courses, original)
})
