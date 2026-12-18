import test from 'node:test'
import assert from 'node:assert/strict'
import { migrateCourseState } from '../src/courses/migrate.ts'
import { courseForImport } from '../src/courses/import.ts'
import { closeDocumentTab, questionBlockReason, sessionForFile } from '../src/courses/documentTabs.ts'
import { clearSentDraft, currentDraft, editDraft } from '../src/courses/questionDrafts.ts'

test('only a deliberately new session or a matching active session can send a question', () => {
  const session = { id: 's', scopeFileIds: ['b'] }
  assert.equal(questionBlockReason(null, undefined, 'a'), null)
  assert.equal(questionBlockReason('s', session, 'b'), null)
  assert.match(questionBlockReason('s', session, 'a'), /关联资料/)
  assert.match(questionBlockReason('s', undefined, 'a'), /新建会话/)
  assert.match(questionBlockReason('s', { ...session, archivedAt: 1 }, 'b'), /归档/)
})

const workspace = {
  tabs: [],
  activeTab: null,
  pages: {},
  zoom: 1,
  activeNoteId: null,
  contextScope: 'selection',
  readerPanel: 'doc',
  attachPageImage: false,
  activeSessionId: null
}

const file = (id, name) => ({
  id,
  name,
  path: `/tmp/${name}`,
  kind: 'pdf',
  ext: 'pdf',
  size: 1,
  mtime: 1,
  hash: `h-${id}`,
  addedAt: 1,
  lastOpenedAt: 1,
  pageCount: 1,
  favorite: false
})

const message = (id, fileId, createdAt) => ({ id, role: 'user', content: id, createdAt, fileId })

test('Ctrl+O and drop target the open course only on its detail page', () => {
  assert.equal(courseForImport({ view: 'course', courseId: 'algorithms' }), 'algorithms')
  assert.equal(courseForImport({ view: 'course', courseId: null }), null)
  for (const view of ['home', 'courses', 'library', 'workspace', 'notes']) {
    assert.equal(courseForImport({ view, courseId: 'previous' }), null)
  }
})

test('question drafts are separate by document and session, including shared and new chats', () => {
  const a = { activeTab: 'A', activeSessionId: 'shared' }
  const b = { activeTab: 'B', activeSessionId: 'shared' }
  const fresh = { activeTab: 'B', activeSessionId: null }
  const question = '为什么完全背包允许重复选择同一件物品？'
  let drafts = editDraft({}, b, question)
  assert.equal(currentDraft(drafts, a), undefined)
  assert.equal(currentDraft(drafts, fresh), undefined)
  drafts = editDraft(drafts, a, '第一行\n第二行')
  drafts = editDraft(drafts, fresh, '另一个问题')
  assert.equal(currentDraft(drafts, b).text, question)
  assert.equal(currentDraft(drafts, a).text, '第一行\n第二行')
  assert.equal(currentDraft(drafts, fresh).text, '另一个问题')
  assert.equal(currentDraft(drafts, workspace), undefined)
  drafts = editDraft(drafts, fresh, '')
  assert.equal(currentDraft(drafts, fresh), undefined)
  assert.equal(currentDraft(drafts, b).text, question)
})

test('returning to a document resumes the draft even before the first question is sent', () => {
  const sessions = [
    { id: 'older', scopeFileIds: ['B'], updatedAt: 1 },
    { id: 'recent', scopeFileIds: ['B'], updatedAt: 2 }
  ]
  const fresh = { activeTab: 'B', activeSessionId: null }
  const current = { ...workspace, tabs: ['B', 'A'], activeTab: 'A', activeSessionId: 'a' }
  let drafts = editDraft({}, { ...fresh, activeSessionId: 'older' }, '草稿')
  assert.equal(sessionForFile(sessions, 'a', 'B', drafts), 'older')
  assert.equal(sessionForFile(sessions.slice(1), 'a', 'B', drafts), 'recent')
  drafts = editDraft(drafts, fresh, '新提问')
  assert.equal(sessionForFile(sessions, 'a', 'B', drafts), null)
  assert.equal(closeDocumentTab(current, sessions, 'A', drafts).activeSessionId, null)
  assert.equal(sessionForFile(sessions, 'recent', 'B', drafts), 'recent')
})

test('late send acknowledgement cannot clear a later edit or a different conversation', () => {
  const first = { activeTab: 'A', activeSessionId: 'first' }
  const other = { activeTab: 'A', activeSessionId: 'other' }
  const original = editDraft({}, first, '你好')
  const sent = currentDraft(original, first)
  const drafts = editDraft(original, other, '另一个草稿')
  const retyped = editDraft(editDraft(drafts, first, ''), first, '你好')
  assert.equal(clearSentDraft(retyped, sent), retyped)
  const cleared = clearSentDraft(drafts, sent)
  assert.equal(currentDraft(cleared, first), undefined)
  assert.equal(currentDraft(cleared, other).text, '另一个草稿')
})

test('closing the active document restores the same conversation as opening the next tab', () => {
  const sessions = [
    { id: 'a', scopeFileIds: ['A'], updatedAt: 8 },
    { id: 'old', scopeFileIds: ['B'], updatedAt: 1 },
    { id: 'recent', scopeFileIds: ['B'], updatedAt: 2 },
    { id: 'hidden', scopeFileIds: ['B'], updatedAt: 3, archivedAt: 4 }
  ]
  const current = { ...workspace, tabs: ['A', 'B'], activeTab: 'A', activeSessionId: 'a' }
  const next = closeDocumentTab(current, sessions, 'A')
  assert.equal(next.activeTab, 'B')
  assert.equal(next.activeSessionId, 'recent')
  assert.equal(next.activeSessionId, sessionForFile(sessions, 'a', 'B'))
  assert.equal(closeDocumentTab(next, sessions, 'B').activeSessionId, null)
  assert.equal(closeDocumentTab(current, [sessions[0]], 'A').activeSessionId, null)
  assert.equal(closeDocumentTab(current, sessions, 'B').activeSessionId, 'a')
  assert.equal(closeDocumentTab({ ...current, activeSessionId: null }, sessions, 'B').activeSessionId, null)
})

test('closing a tab keeps a shared conversation when it covers the remaining file', () => {
  const sessions = [
    { id: 'newer', scopeFileIds: ['B'], updatedAt: 2 },
    { id: 'shared', scopeFileIds: ['A', 'B'], updatedAt: 1 }
  ]
  const current = { ...workspace, tabs: ['B', 'A'], activeTab: 'A', activeSessionId: 'shared' }
  assert.equal(closeDocumentTab(current, sessions, 'A').activeSessionId, 'shared')
})

test('legacy messages group into one session per document', () => {
  const out = migrateCourseState({
    files: [file('f1', 'A.pdf'), file('f2', 'B.pdf')],
    notes: [{ id: 'n1', title: 'N', body: '', refs: [], createdAt: 1, updatedAt: 1 }],
    messages: [
      message('m1', 'f1', 10),
      message('m2', 'f2', 20),
      message('m3', 'f1', 30),
      message('m4', undefined, 40)
    ],
    workspace
  })

  assert.equal(out.courses.length, 0)
  assert.equal(out.sessions.length, 3)

  const first = out.sessions.find((session) => session.scopeFileIds[0] === 'f1')
  assert.equal(first.title, '历史对话 · A.pdf')
  assert.equal(first.lastFileId, 'f1')
  assert.equal(out.messages.filter((item) => item.sessionId === first.id).length, 2)
  assert.equal(out.messages.find((item) => item.id === 'm3').sessionId, first.id)

  const orphan = out.sessions.find((session) => session.scopeFileIds.length === 0)
  assert.equal(orphan.lastFileId, null)
  assert.equal(out.messages.find((item) => item.id === 'm4').sessionId, orphan.id)

  assert.ok(out.files.every((item) => item.courseId === null))
  assert.equal(out.notes[0].courseId, null)
  assert.equal(out.workspace.activeSessionId, null)
})

test('messages without a session are attached even when courses already exist', () => {
  const out = migrateCourseState({
    files: [file('f1', 'A.pdf')],
    notes: [],
    messages: [message('m1', 'f1', 1)],
    workspace,
    courses: [],
    sessions: []
  })
  assert.equal(out.sessions.length, 1)
  assert.equal(out.messages[0].sessionId, out.sessions[0].id)
})

test('migration leaves an already migrated state alone', () => {
  const first = migrateCourseState({ files: [file('f1', 'A.pdf')], notes: [], messages: [message('m1', 'f1', 1)], workspace })
  const again = migrateCourseState({
    files: first.files,
    notes: first.notes,
    messages: first.messages,
    workspace: first.workspace,
    courses: first.courses,
    sessions: first.sessions
  })
  assert.equal(again.sessions.length, first.sessions.length)
  assert.equal(again.sessions[0].id, first.sessions[0].id)
  assert.deepEqual(again.messages.map((item) => item.sessionId), first.messages.map((item) => item.sessionId))
})
