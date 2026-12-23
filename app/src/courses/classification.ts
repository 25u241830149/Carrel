import type { Course } from '../types'
import { displayTerm } from './terms.ts'

export function matchesCourse (filter: string, courseId?: string | null) {
  if (filter === 'all') return true
  if (filter === 'filed') return Boolean(courseId)
  if (filter === 'unfiled') return !courseId
  return courseId === filter
}

/** A deleted course must not hide saved work, even when generation finishes after deletion. */
export function withExistingCourse<T extends { courseId: string | null }> (item: T, courses: Pick<Course, 'id'>[]): T {
  if (item.courseId === null || courses.some(course => course.id === item.courseId)) return item
  return { ...item, courseId: null }
}

/** Keep short names in the usual case, but distinguish repeated courses across semesters. */
export function courseOptions (courses: Course[]) {
  const counts = new Map<string, number>()
  for (const { name } of courses) counts.set(name, (counts.get(name) ?? 0) + 1)
  return courses.map(({ id, name, term, archivedAt }) => {
    const parts = [name]
    if ((counts.get(name) ?? 0) > 1) parts.push(displayTerm(term) || '未指定学期')
    if (archivedAt) parts.push('已归档')
    return { id, label: parts.join(' · ') }
  })
}
