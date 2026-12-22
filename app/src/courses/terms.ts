import type { Course } from '../types'

/** Local school calendar. January and February finish the previous autumn. */
export function currentTerm (date = new Date()): string {
  const month = date.getMonth() + 1
  const year = date.getFullYear()
  if (month < 3) return `${year - 1} 秋`
  return `${year} ${month < 9 ? '春' : '秋'}`
}

export function termOptions (date = new Date()): string[] {
  const year = date.getFullYear()
  const terms: string[] = []
  for (let y = year + 1; y >= year - 5; y--) {
    terms.push(`${y} 秋`, `${y} 春`)
  }
  return terms
}

const standardTerm = /^\d{4} [春秋]$/

export function courseGroupKey (course: Course): string {
  if (course.archivedAt) return 'archived'
  const term = course.term?.trim()
  if (!term) return 'unspecified'
  return standardTerm.test(term) ? term : 'other'
}

export interface CourseGroup {
  key: string
  label: string
  courses: Course[]
  defaultOpen: boolean
}

function termOrder (term: string): number {
  return Number(term.slice(0, 4)) * 2 + Number(term.endsWith('秋'))
}

/** Keep the original order within each semester. Archive is independent of dates. */
export function groupCourses (courses: Course[], current: string) {
  const buckets = new Map<string, Course[]>()
  for (const course of courses) {
    const key = courseGroupKey(course)
    const bucket = buckets.get(key)
    if (bucket) bucket.push(course)
    else buckets.set(key, [course])
  }

  const group = (key: string, label: string, defaultOpen = false): CourseGroup =>
    ({ key, label, courses: buckets.get(key) ?? [], defaultOpen })
  const now = termOrder(current)
  const terms = Array.from(buckets.keys()).filter(key => standardTerm.test(key))
  const future = terms.filter(key => termOrder(key) > now).sort((a, b) => termOrder(a) - termOrder(b))
  const past = terms.filter(key => termOrder(key) < now).sort((a, b) => termOrder(b) - termOrder(a))
  const semesters = [
    group(current, `本学期 · ${current}`, true),
    ...future.map(key => group(key, `${key} · 未来学期`)),
    ...past.map(key => group(key, key))
  ]
  if (buckets.has('other')) semesters.push(group('other', '其他学期'))
  if (buckets.has('unspecified')) semesters.push(group('unspecified', '未指定学期', true))
  return { semesters, archived: group('archived', '已归档') }
}
