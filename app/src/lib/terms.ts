export type TermSeason = '秋' | '春'

export const TERM_SEASONS: ReadonlyArray<{ value: TermSeason; label: string }> = [
  { value: '秋', label: '秋季学期' },
  { value: '春', label: '春季学期' }
]

const SEASON_WEIGHT: Record<string, number> = {
  春: 1,
  夏: 2,
  秋: 3,
  冬: 4
}

export function currentAcademicTerm (now = new Date()): { academicYear: string; season: TermSeason } {
  const year = now.getFullYear()
  const month = now.getMonth() + 1
  if (month >= 8) return { academicYear: `${year}-${year + 1}`, season: '秋' }
  if (month === 1) return { academicYear: `${year - 1}-${year}`, season: '秋' }
  return { academicYear: `${year - 1}-${year}`, season: '春' }
}

export function formatAcademicTerm (academicYear: string, season: TermSeason): string {
  return `${academicYear} ${season}`
}

export function currentTerm (now = new Date()): string {
  const { academicYear, season } = currentAcademicTerm(now)
  return formatAcademicTerm(academicYear, season)
}

/**
 * Generates descending academic year options (`YYYY-(YYYY+1)`) spanning
 * 2 years ahead through 4 years behind the current academic year.
 */
export function academicYearOptions (now = new Date()): string[] {
  const { academicYear } = currentAcademicTerm(now)
  const startYear = Number(academicYear.slice(0, 4))
  const list: string[] = []
  for (let y = startYear + 2; y >= startYear - 4; y -= 1) {
    list.push(`${y}-${y + 1}`)
  }
  return list
}

export function sortTermKey (term?: string): number {
  const trimmed = term?.trim()
  if (!trimmed) return Number.NEGATIVE_INFINITY
  const academic = /^(\d{4})\s*[-–]\s*(\d{4})\s*(春|夏|秋|冬)$/.exec(trimmed)
  if (academic) {
    const startYear = Number(academic[1])
    const endYear = Number(academic[2])
    const season = academic[3]
    const calendarYear = season === '秋' || season === '冬' ? startYear : endYear
    return calendarYear * 10 + SEASON_WEIGHT[season]
  }
  const single = /^(\d{4})\s*(春|夏|秋|冬)$/.exec(trimmed)
  if (single) {
    return Number(single[1]) * 10 + SEASON_WEIGHT[single[2]]
  }
  return -1
}

export interface TermGroup<T> {
  key: string
  label: string
  items: T[]
}

export function groupCoursesByTerm<T extends { term?: string }> (courses: T[]): TermGroup<T>[] {
  const map = new Map<string, T[]>()
  for (const course of courses) {
    const key = course.term?.trim() ?? ''
    const list = map.get(key)
    if (list) list.push(course)
    else map.set(key, [course])
  }
  return Array.from(map.entries())
    .sort(([a], [b]) => {
      const diff = sortTermKey(b) - sortTermKey(a)
      if (diff !== 0) return diff
      return a.localeCompare(b, 'zh-CN')
    })
    .map(([key, items]) => ({
      key,
      label: key || '未设置学期',
      items
    }))
}
