import type { FileRec, PersistedState } from '../types'
import type { QuestionDrafts } from './questionDrafts'
import { closeDocumentTab } from './documentTabs.ts'

type Library = Pick<PersistedState, 'files' | 'fileTrash' | 'sessions' | 'workspace'>

// Keep the document id, anchors and annotations intact. The index hides the
// resource while its file is absent and reuses that identity on restore.
export function trashFile (state: Library, file: FileRec, drafts: QuestionDrafts, now: number) {
  const sessions = state.sessions.map((session) =>
    !session.archivedAt && session.scopeFileIds.includes(file.id)
      ? { ...session, archivedAt: now, archivedByRemoval: true }
      : session
  )
  const workspace = closeDocumentTab(state.workspace, sessions, file.id, drafts)
  if (sessions.some((s) => s.id === workspace.activeSessionId && s.archivedByRemoval)) {
    workspace.activeSessionId = null
  }
  return {
    files: state.files.filter((other) => other.id !== file.id),
    fileTrash: [{ ...file, deletedAt: now }, ...state.fileTrash],
    sessions,
    workspace
  }
}

export function restoreTrashedFile (state: Library, id: string) {
  const item = state.fileTrash.find((f) => f.id === id)
  if (!item || state.files.some((f) => f.id === id || f.path === item.path)) return null
  const { deletedAt: _deletedAt, ...file } = item
  const fileTrash = state.fileTrash.filter((f) => f.id !== id)
  const files = [{ ...file, missing: false }, ...state.files]
  const sessions = state.sessions.map((session) => {
    if (!session.archivedByRemoval || !session.scopeFileIds.includes(id)) return session
    if (!session.scopeFileIds.every((fid) => files.some((f) => f.id === fid))) return session
    return { ...session, archivedAt: undefined, archivedByRemoval: undefined }
  })
  return { files, fileTrash, sessions }
}
