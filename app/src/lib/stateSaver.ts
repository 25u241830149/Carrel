export type SaveStatus = 'saved' | 'saving' | 'error'

interface SaveHooks {
  write: () => Promise<void>
  status: (status: SaveStatus) => void
  collectPending: () => void
}

/** Debounce autosaves. Only the latest revision can confirm a successful save. */
export function createStateSaver ({ write, status, collectPending }: SaveHooks) {
  let revision = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  let flushing: Promise<boolean> | undefined

  async function save () {
    try {
      await write()
      return true
    } catch {
      return false
    }
  }

  // Reading progress can be saved quietly, but a write failure is always visible.
  function persist (quiet = false) {
    const current = ++revision
    if (!quiet) status('saving')
    if (flushing) return
    clearTimeout(timer)
    timer = setTimeout(async () => {
      const saved = await save()
      if (current === revision) status(saved ? 'saved' : 'error')
    }, 350)
  }

  async function flushLatest () {
    status('saving')
    collectPending()
    // Edits can arrive while the main process is still writing the snapshot.
    // Drain them before acknowledging an exit request.
    clearTimeout(timer)
    let current: number
    let saved: boolean
    do {
      current = ++revision
      saved = await save()
      collectPending()
    } while (current !== revision)
    flushing = undefined
    status(saved ? 'saved' : 'error')
    return saved
  }

  function flush () {
    flushing ??= flushLatest()
    return flushing
  }

  return { persist, flush }
}
