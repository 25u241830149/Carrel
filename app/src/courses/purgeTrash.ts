import type { PersistedState, Session } from '../types'

export type TrashKind = 'file' | 'note'
export interface TrashEntry { id: string; deletedAt: number }

function without<T> (records: Record<string, T>, ids: Set<string>) {
  return Object.fromEntries(Object.entries(records).filter(([id]) => !ids.has(id)))
}

// Keep incoming citations readable, including those in the other recycle bin.
// Drop the deleted item's own links and only the anchors no longer in use.
function pruneSources (state: PersistedState, removed: Set<string>) {
  const resources = { ...state.resources }
  const anchors = { ...state.anchors }
  const links = { ...state.links }
  const candidates = new Set<string>()
  const retained = new Set<string>()
  for (const link of Object.values(links)) {
    if (removed.has(anchors[link.fromAnchorId]?.resourceId)) {
      delete links[link.id]
      candidates.add(link.toAnchorId)
    } else {
      retained.add(link.fromAnchorId)
      retained.add(link.toAnchorId)
    }
  }
  for (const annotation of state.annotations) {
    if (!removed.has(annotation.resourceId)) retained.add(annotation.anchorId)
  }
  const referenced = new Set<string>()
  for (const anchor of Object.values(anchors)) {
    if (retained.has(anchor.id)) referenced.add(anchor.resourceId)
    else if (removed.has(anchor.resourceId) || candidates.has(anchor.id)) delete anchors[anchor.id]
  }
  for (const id of removed) {
    if (referenced.has(id)) resources[id] = { ...resources[id], availability: 'deleted' }
    else delete resources[id]
  }
  return { resources, anchors, links }
}

function detachFiles (session: Session, ids: Set<string>, available: Set<string>): Session {
  const scopeFileIds = session.scopeFileIds.filter((id) => !ids.has(id))
  if (scopeFileIds.length === session.scopeFileIds.length && !ids.has(session.lastFileId ?? '')) return session
  const lastFileId = session.lastFileId && scopeFileIds.includes(session.lastFileId)
    ? session.lastFileId
    : scopeFileIds[0] ?? null
  const next = { ...session, scopeFileIds, lastFileId }
  // A history-only conversation stays archived. A multi-file conversation
  // can reopen as soon as all remaining sources have been restored.
  if (!session.archivedByRemoval) return next
  if (!scopeFileIds.length) return { ...next, archivedByRemoval: undefined }
  if (!scopeFileIds.every((id) => available.has(id))) return next
  return { ...next, archivedAt: undefined, archivedByRemoval: undefined }
}

/** Only delete entries that were actually shown in the confirmation dialog. */
export function planTrashPurge (state: PersistedState, kind: TrashKind, entries: TrashEntry[]) {
  const trash = kind === 'file' ? state.fileTrash : state.noteTrash
  const active = kind === 'file' ? state.files : state.notes
  const targets = new Map(entries.map((entry) => [entry.id, entry.deletedAt]))
  const ids = new Set(targets.keys())
  if (!ids.size || ids.size !== entries.length || active.some((item) => ids.has(item.id))) return null
  const matches = trash.filter((item) => ids.has(item.id))
  if (matches.length !== ids.size || new Set(matches.map((item) => item.id)).size !== ids.size ||
      matches.some((item) => targets.get(item.id) !== item.deletedAt)) return null

  const resourceKind = kind === 'file' ? 'document' : 'note'
  const removed = new Set(Object.values(state.resources)
    .filter((resource) => resource.kind === resourceKind && ids.has(resource.sourceId))
    .map((resource) => resource.id))
  const sources = pruneSources(state, removed)

  if (kind === 'note') {
    return {
      ...sources,
      noteTrash: state.noteTrash.filter((note) => !ids.has(note.id)),
      noteBlocks: without(state.noteBlocks, ids),
      notePositions: without(state.notePositions, ids),
      sessions: state.sessions.map((session) => session.scopeNoteIds?.some((id) => ids.has(id))
        ? { ...session, scopeNoteIds: session.scopeNoteIds.filter((id) => !ids.has(id)) }
        : session)
    }
  }
  const available = new Set(state.files.map((file) => file.id))
  return {
    ...sources,
    fileTrash: state.fileTrash.filter((file) => !ids.has(file.id)),
    annotations: state.annotations.filter((item) => !removed.has(item.resourceId)),
    legacyAnnotations: state.legacyAnnotations?.filter((item) => !ids.has(item.fileId)),
    readingStates: without(state.readingStates ?? {}, removed),
    workspace: { ...state.workspace, pages: without(state.workspace.pages, ids) },
    sessions: state.sessions.map((session) => detachFiles(session, ids, available))
  }
}
