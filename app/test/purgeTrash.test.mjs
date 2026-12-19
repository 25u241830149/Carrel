import { test } from 'node:test'
import assert from 'node:assert/strict'
import { planTrashPurge } from '../src/courses/purgeTrash.ts'
import { restoreTrashedFile } from '../src/courses/fileTrash.ts'
import { sourceStatus } from '../src/notes/sourceStatus.ts'
import { planResourceSync } from '../src/index/resources.ts'
import { createAnnotationService } from '../src/reader/annotationService.ts'

function library () {
  return {
    files: [{ id: 'live', path: 'book.pdf' }],
    fileTrash: [{ id: 'old', path: 'book.pdf', deletedAt: 1 }, { id: 'second', path: 'two.pdf', deletedAt: 2 }],
    notes: [{ id: 'keep', body: '摘录 [来源](csref:cite)', refs: [] }],
    noteTrash: [{ id: 'draft', body: '正文', deletedAt: 3 }, { id: 'other', deletedAt: 4 }],
    noteBlocks: { draft: ['正文'], other: ['其他'] },
    notePositions: { draft: {}, keep: {} },
    resources: {
      doc: { id: 'doc', kind: 'document', sourceId: 'old' },
      two: { id: 'two', kind: 'document', sourceId: 'second' },
      active: { id: 'active', kind: 'document', sourceId: 'live' },
      keptNote: { id: 'keptNote', kind: 'note', sourceId: 'keep' },
      removedNote: { id: 'removedNote', kind: 'note', sourceId: 'draft' }
    },
    anchors: {
      quote: { id: 'quote', resourceId: 'doc', snapshot: { text: '摘录' } },
      own: { id: 'own', resourceId: 'doc' },
      from: { id: 'from', resourceId: 'keptNote' },
      target: { id: 'target', resourceId: 'removedNote' },
      block: { id: 'block', resourceId: 'removedNote', snapshot: { text: '正文' } },
      shared: { id: 'shared', resourceId: 'active' }
    },
    links: {
      cite: { id: 'cite', fromAnchorId: 'from', toAnchorId: 'quote' },
      reference: { id: 'reference', fromAnchorId: 'from', toAnchorId: 'target' },
      outgoing: { id: 'outgoing', fromAnchorId: 'block', toAnchorId: 'shared' }
    },
    annotations: [{ resourceId: 'doc', anchorId: 'quote' }, { resourceId: 'active', anchorId: 'shared' }],
    legacyAnnotations: [{ fileId: 'old' }, { fileId: 'live' }],
    readingStates: { doc: {}, active: {} },
    workspace: { pages: { old: 9, live: 3 } },
    sessions: [
      { id: 'alone', scopeFileIds: ['old'], lastFileId: 'old', archivedAt: 1, archivedByRemoval: true },
      { id: 'multi', scopeFileIds: ['old', 'live'], lastFileId: 'old', archivedAt: 1, archivedByRemoval: true },
      { id: 'wait', scopeFileIds: ['old', 'second'], archivedAt: 1, archivedByRemoval: true },
      { id: 'manual', scopeFileIds: ['old', 'live'], archivedAt: 8, scopeNoteIds: ['draft', 'keep'] }
    ],
    messages: [{ sessionId: 'alone', content: '历史回答', fileId: 'old' }]
  }
}

test('one file purge removes only its progress and annotations, preserving citations across reload', () => {
  const state = library()
  const before = structuredClone(state)
  const next = { ...state, ...planTrashPurge(state, 'file', [state.fileTrash[0]]) }
  assert.deepEqual(state, before)
  assert.deepEqual(next.fileTrash, [state.fileTrash[1]])
  assert.equal(next.files, state.files)
  assert.equal(next.notes, state.notes)
  assert.equal(next.noteTrash, state.noteTrash)
  assert.deepEqual(next.workspace.pages, { live: 3 })
  assert.deepEqual(next.readingStates, { active: {} })
  assert.deepEqual(next.annotations, [state.annotations[1]])
  assert.deepEqual(next.legacyAnnotations, [state.legacyAnnotations[1]])
  assert.equal(next.anchors.own, undefined)
  assert.equal(next.anchors.quote.snapshot.text, '摘录')
  const reopened = JSON.parse(JSON.stringify(next))
  reopened.resources = planResourceSync(reopened).resources
  assert.equal(sourceStatus('cite', reopened).status, 'deleted')
  assert.equal(restoreTrashedFile(reopened, 'old'), null)
})

test('purge preserves chat history, manual archives and sessions awaiting another file', () => {
  const state = library()
  const next = { ...state, ...planTrashPurge(state, 'file', [state.fileTrash[0]]) }
  const [alone, multi, wait, manual] = next.sessions
  assert.equal(next.messages, state.messages)
  assert.deepEqual(alone.scopeFileIds, [])
  assert.equal(alone.lastFileId, null)
  assert.equal(alone.archivedAt, 1)
  assert.equal(alone.archivedByRemoval, undefined)
  assert.deepEqual(multi.scopeFileIds, ['live'])
  assert.equal(multi.lastFileId, 'live')
  assert.equal(multi.archivedAt, undefined)
  assert.equal(manual.archivedAt, 8)
  assert.equal(wait.archivedAt, 1)
  assert.equal(restoreTrashedFile(next, 'second').sessions[2].archivedAt, undefined)
})

test('clearing notes removes blocks and their outgoing links but preserves shared anchors and incoming references', () => {
  const state = library()
  const next = { ...state, ...planTrashPurge(state, 'note', state.noteTrash) }
  assert.deepEqual(next.noteTrash, [])
  assert.deepEqual(next.noteBlocks, {})
  assert.deepEqual(next.notePositions, { keep: {} })
  assert.equal(next.fileTrash, state.fileTrash)
  assert.equal(next.notes, state.notes)
  assert.equal(next.annotations, state.annotations)
  assert.equal(next.anchors.shared, state.anchors.shared)
  assert.equal(next.anchors.block, undefined)
  assert.equal(next.links.outgoing, undefined)
  assert.equal(sourceStatus('reference', next).status, 'deleted')
  assert.deepEqual(next.sessions[3].scopeNoteIds, ['keep'])
})

test('clearing files leaves later arrivals alone, even with the same name or path', () => {
  const state = library()
  const later = { id: 'later', path: 'two.pdf', deletedAt: 5 }
  const snapshot = state.fileTrash.slice()
  state.fileTrash.unshift(later)
  const next = planTrashPurge(state, 'file', snapshot)
  assert.deepEqual(next.fileTrash, [later])
  assert.equal(next.resources.two, undefined)
  assert.equal(next.sessions[2].archivedAt, 1)
  assert.deepEqual(next.sessions[2].scopeFileIds, [])
})

test('stale, active, duplicate and cross-bin targets reject the whole request', () => {
  const state = library()
  const [first, second] = state.fileTrash
  assert.equal(planTrashPurge(state, 'file', []), null)
  assert.equal(planTrashPurge(state, 'file', [first, first]), null)
  assert.equal(planTrashPurge(state, 'file', [first, { ...second, deletedAt: 9 }]), null)
  assert.equal(planTrashPurge(state, 'file', state.noteTrash), null)
  state.files.push(first)
  assert.equal(planTrashPurge(state, 'file', state.fileTrash), null)
  state.noteTrash.splice(0, 1)
  assert.equal(planTrashPurge(state, 'note', [{ id: 'draft', deletedAt: 3 }]), null)
})

test('clearing annotation undo history cannot resurrect annotations on a purged document', async () => {
  let list = [{ id: 'a', resourceId: 'old' }, { id: 'b', resourceId: 'live' }]
  const service = createAnnotationService({
    port: { read: () => list, write: (items) => { list = items } },
    anchorService: { getAnchor: () => undefined, removeIfUnused: () => {} },
    transactions: { run: (_id, prepare) => prepare({}) }
  })
  await service.remove('a')
  await service.remove('b')
  service.clearUndo('old')
  assert.equal(await service.undo('old'), false)
  assert.equal(await service.undo('live'), true)
  assert.deepEqual(list.map((item) => item.id), ['b'])
})
