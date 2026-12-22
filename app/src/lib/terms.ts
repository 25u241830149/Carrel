const SEASON_WEIGHT: Record<string, number> = {
  春: 1,
  夏: 2,
  秋: 3,
  冬: 4
}

export function currentTerm (now = new Date()): string {
  const year = now.getFullYear()
  return now.getMonth() + 1 >= 8 ? `${year} 秋` : `${year} 春`
}

/**
 * Generates descending `YYYY 秋 / YYYY 春` options from the current term back to `year - 4`
 * (no future terms), preserving any existing non-standard term values so legacy courses stay selectable.
 */
export function termOptions (existingTerms: (string | undefined)[] = [], now = new Date()): string[] {
  const year = now.getFullYear()
  const isFall = now.getMonth() + 1 >= 8
  const base: string[] = []
  for (let y = year; y >= year - 4; y -= 1) {
    if (y < year || isFall) base.push(`${y} 秋`)
    base.push(`${y} 春`)
  }
  const seen = new Set(base)
  const extras: string[] = []
  for (const raw of existingTerms) {
    const term = raw?.trim()
    if (term && !seen.has(term)) {
      seen.add(term)
      extras.push(term)
    }
  }
  return [...base, ...extras]
}

export function sortTermKey (term?: string): number {
  const trimmed = term?.trim()
  if (!trimmed) return Number.NEGATIVE_INFINITY
  const match = /^(\d{4})\s*(春|夏|秋|冬)$/.exec(trimmed)
  if (!match) return -1
  return Number(match[1]) * 10 + SEASON_WEIGHT[match[2]]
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
