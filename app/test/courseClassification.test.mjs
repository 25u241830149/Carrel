import test from 'node:test'
import assert from 'node:assert/strict'
import { courseOptions, matchesCourse, withExistingCourse } from '../src/courses/classification.ts'

const courses = [
  { id: 'ux', name: '人机交互' },
  { id: 'math', name: '高等数学', term: '2026年秋季学期' },
  { id: 'math-old', name: '高等数学', term: '2026 春', archivedAt: 123 }
]

test('course filters split files and notes into complementary groups including legacy records', () => {
  const ids = [undefined, null, 'math', 'math-old', 'ux']
  const filter = value => ids.filter(id => matchesCourse(value, id))
  assert.deepEqual(filter('all'), ids)
  assert.deepEqual(filter('filed'), ['math', 'math-old', 'ux'])
  assert.deepEqual(filter('unfiled'), [undefined, null])
  assert.deepEqual(filter('math'), ['math'])
})

test('duplicate names show the semester and archived courses remain selectable', () => {
  assert.deepEqual(courseOptions(courses), [
    { id: 'ux', label: '人机交互' },
    { id: 'math', label: '高等数学 · 2026-2027 秋' },
    { id: 'math-old', label: '高等数学 · 2025-2026 春 · 已归档' }
  ])
})

test('orphaned studio items become unfiled once, preserving answers, branches and sources', () => {
  for (const data of [{ questions: [{ userChoice: 0 }] }, { root: { children: [{ id: 'branch' }] } }]) {
    const item = { ...data, sourceFileIds: ['f'], sourceNoteIds: ['n'], courseId: 'math-old' }
    assert.equal(withExistingCourse(item, courses), item)
    const recovered = withExistingCourse(item, [])
    assert.deepEqual(recovered, { ...item, courseId: null })
    assert.equal(withExistingCourse(recovered, courses), recovered)
    assert.equal(item.courseId, 'math-old')
  }
})
