import type { Note, WorkspaceState } from '../types'

type NoteTabs = Pick<WorkspaceState, 'noteTabs' | 'activeNoteId'>
const limit = 5

/** Tabs are stored least-recently used first. Closing a tab never removes the note. */
export function openNoteTab ({ noteTabs = [] }: NoteTabs, id: string) {
  return { noteTabs: [...noteTabs.filter(tab => tab !== id), id].slice(-limit), activeNoteId: id }
}

function resolveActiveTab (noteTabs: string[], activeNoteId: string | null) {
  return {
    noteTabs,
    activeNoteId: activeNoteId && noteTabs.includes(activeNoteId) ? activeNoteId : noteTabs.at(-1) ?? null
  }
}

export function closeNoteTab ({ noteTabs = [], activeNoteId }: NoteTabs, id: string) {
  return resolveActiveTab(noteTabs.filter(tab => tab !== id), activeNoteId)
}

export function restoreNoteTabs ({ noteTabs, activeNoteId }: NoteTabs, notes: Pick<Note, 'id'>[]) {
  const known = new Set(notes.map(note => note.id))
  // Only legacy workspaces lack the field. An empty list means the user closed every tab.
  if (!Array.isArray(noteTabs)) {
    const tabs = notes.slice(0, limit).map(note => note.id)
    const active = activeNoteId && known.has(activeNoteId) ? activeNoteId : tabs[0] ?? null
    if (active && !tabs.includes(active)) tabs[limit - 1] = active
    return { noteTabs: tabs, activeNoteId: active }
  }
  return resolveActiveTab(noteTabs.filter(id => known.has(id)).slice(-limit), activeNoteId)
}
