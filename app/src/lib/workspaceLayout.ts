export type PaneKey = 'reader' | 'ai' | 'notes'

export const PANE_KEYS: readonly PaneKey[] = ['reader', 'ai', 'notes']
export const PANE_COLLAPSED_SIZE = 2.4
export const PANE_MIN_SIZE = 18
export const PANE_DEFAULT_SIZES: Record<PaneKey, number> = {
  reader: 46,
  ai: 28,
  notes: 26
}

export type PaneTuple = [number, number, number]
export type PaneCollapsedState = Record<PaneKey, boolean>

function round1 (value: number): number {
  return Math.round(value * 100) / 100
}

function normalizeToHundred (values: PaneTuple, adjustable: PaneKey[]): PaneTuple {
  const next: PaneTuple = [round1(values[0]), round1(values[1]), round1(values[2])]
  const sum = round1(next[0] + next[1] + next[2])
  const diff = round1(100 - sum)
  if (diff !== 0 && adjustable.length > 0) {
    const idx = PANE_KEYS.indexOf(adjustable[adjustable.length - 1])
    next[idx] = round1(next[idx] + diff)
  }
  return next
}

/**
 * Collapses `target` without changing the collapsed state of any sibling.
 * Freed space is split proportionally across currently expanded siblings.
 * Returns null when `target` is already collapsed or is the last expanded pane.
 */
export function collapsePaneLayout (
  current: PaneTuple,
  collapsed: PaneCollapsedState,
  target: PaneKey
): PaneTuple | null {
  if (collapsed[target]) return null
  const recipients = PANE_KEYS.filter((key) => key !== target && !collapsed[key])
  if (recipients.length === 0) return null

  const targetIdx = PANE_KEYS.indexOf(target)
  const freed = Math.max(0, current[targetIdx] - PANE_COLLAPSED_SIZE)
  const next: PaneTuple = [...current]
  next[targetIdx] = PANE_COLLAPSED_SIZE

  for (const key of PANE_KEYS) {
    if (key !== target && collapsed[key]) {
      next[PANE_KEYS.indexOf(key)] = PANE_COLLAPSED_SIZE
    }
  }

  const recipientTotal = recipients.reduce((sum, key) => sum + current[PANE_KEYS.indexOf(key)], 0)
  for (const key of recipients) {
    const idx = PANE_KEYS.indexOf(key)
    const share = recipientTotal > 0 ? current[idx] / recipientTotal : 1 / recipients.length
    next[idx] = current[idx] + freed * share
  }

  return normalizeToHundred(next, recipients)
}

/**
 * Expands `target` without expanding any other collapsed sibling.
 * Space is reclaimed proportionally from currently expanded siblings while
 * respecting `PANE_MIN_SIZE` for every expanded pane.
 */
export function expandPaneLayout (
  current: PaneTuple,
  collapsed: PaneCollapsedState,
  remembered: Record<PaneKey, number>,
  target: PaneKey
): PaneTuple | null {
  if (!collapsed[target]) return null
  const targetIdx = PANE_KEYS.indexOf(target)
  const donors = PANE_KEYS.filter((key) => key !== target && !collapsed[key])
  const stillCollapsed = PANE_KEYS.filter((key) => key !== target && collapsed[key])

  const next: PaneTuple = [...current]
  for (const key of stillCollapsed) {
    next[PANE_KEYS.indexOf(key)] = PANE_COLLAPSED_SIZE
  }

  const maxAvailableForAllExpanded = 100 - stillCollapsed.length * PANE_COLLAPSED_SIZE
  if (donors.length === 0) {
    next[targetIdx] = maxAvailableForAllExpanded
    return normalizeToHundred(next, [target])
  }

  const maxTarget = maxAvailableForAllExpanded - donors.length * PANE_MIN_SIZE
  const desired = Math.min(Math.max(remembered[target], PANE_MIN_SIZE), maxTarget)
  const need = Math.max(0, desired - PANE_COLLAPSED_SIZE)
  next[targetIdx] = desired

  const slack = donors.map((key) => Math.max(0, current[PANE_KEYS.indexOf(key)] - PANE_MIN_SIZE))
  const totalSlack = slack.reduce((sum, v) => sum + v, 0)

  let remaining = need
  donors.forEach((key, i) => {
    const idx = PANE_KEYS.indexOf(key)
    const base = Math.max(PANE_MIN_SIZE, current[idx])
    if (totalSlack <= 0) {
      next[idx] = base
      return
    }
    const take = Math.min(slack[i], (slack[i] / totalSlack) * need)
    next[idx] = base - take
    remaining -= take
  })

  if (remaining > 0.01) {
    for (let i = donors.length - 1; i >= 0 && remaining > 0.01; i--) {
      const idx = PANE_KEYS.indexOf(donors[i])
      const avail = Math.max(0, next[idx] - PANE_MIN_SIZE)
      const take = Math.min(avail, remaining)
      next[idx] -= take
      remaining -= take
    }
  }

  return normalizeToHundred(next, [target, ...donors])
}
