import type { Session, WorkspaceState } from '../types'

type Context = Pick<WorkspaceState, 'activeTab' | 'activeSessionId'>
export interface QuestionDraft {
  fileId: string
  sessionId: string | null
  text: string
}
export type QuestionDrafts = Record<string, QuestionDraft>

// A shared session can be used with several documents. null is the unsent
// first question of a new conversation, scoped to this file only.
function key (fileId: string, sessionId: string | null): string {
  return JSON.stringify([fileId, sessionId])
}

export function currentDraft (drafts: QuestionDrafts, workspace: Context): QuestionDraft | undefined {
  if (!workspace.activeTab) return undefined
  return drafts[key(workspace.activeTab, workspace.activeSessionId)]
}

export function editDraft (drafts: QuestionDrafts, workspace: Context, text: string): QuestionDrafts {
  const { activeTab: fileId, activeSessionId: sessionId } = workspace
  if (!fileId) return drafts
  const next = { ...drafts }
  const id = key(fileId, sessionId)
  // Keep insertion order in sync with the last edit for tab restoration.
  delete next[id]
  if (text) next[id] = { fileId, sessionId, text }
  return next
}

/** Resume the last draft, including a new conversation with no session id yet. */
export function draftForFile (drafts: QuestionDrafts, fileId: string, sessions: Session[]): QuestionDraft | undefined {
  return Object.values(drafts).reverse().find((draft) => draft.fileId === fileId && (
    draft.sessionId === null || sessions.some((session) =>
      session.id === draft.sessionId && !session.archivedAt && session.scopeFileIds.includes(fileId))
  ))
}

/** Only clear the exact edit submitted, even if the user retyped the same text. */
export function clearSentDraft (drafts: QuestionDrafts, sent: QuestionDraft): QuestionDrafts {
  const id = key(sent.fileId, sent.sessionId)
  if (drafts[id] !== sent) return drafts
  const next = { ...drafts }
  delete next[id]
  return next
}
