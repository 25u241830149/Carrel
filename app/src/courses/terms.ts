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
