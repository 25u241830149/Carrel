import type { Session, WorkspaceState } from '../types'
import { draftForFile, type QuestionDrafts } from './questionDrafts.ts'

/** Opening a tab and falling back to it after a close use the same conversation. */
export function sessionForFile (
  sessions: Session[], activeId: string | null, fileId: string | null, drafts: QuestionDrafts = {}
): string | null {
  if (!fileId) return null
  let latest: Session | undefined
  for (const session of sessions) {
    if (session.archivedAt || !session.scopeFileIds.includes(fileId)) continue
    if (session.id === activeId) return session.id
    if (!latest || latest.updatedAt < session.updatedAt) latest = session
  }
  const draft = draftForFile(drafts, fileId, sessions)
  return draft ? draft.sessionId : latest?.id ?? null
}

export function closeDocumentTab (
  workspace: WorkspaceState, sessions: Session[], id: string, drafts: QuestionDrafts = {}
): WorkspaceState {
  const tabs = workspace.tabs.filter((tab) => tab !== id)
  // An inactive tab must not replace a deliberately blank new conversation.
  if (workspace.activeTab !== id) return { ...workspace, tabs }
  const activeTab = tabs.at(-1) ?? null
  const activeSessionId = sessionForFile(sessions, workspace.activeSessionId, activeTab, drafts)
  return { ...workspace, tabs, activeTab, activeSessionId }
}
