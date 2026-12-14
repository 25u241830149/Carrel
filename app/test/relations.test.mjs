import test from 'node:test'
import assert from 'node:assert/strict'
import {
  fileRelationSummary,
  notesLinkedToMessage,
  relationsForDocument,
  relationsForNote
} from '../src/shared/services/relations.ts'

function sampleGraph () {
  return {
    files: [
      { id: 'f1', name: '第04讲_启发式评估.pdf', path: '/a.pdf', kind: 'pdf', ext: 'pdf', size: 100, mtime: 1, hash: 'h1', addedAt: 1, lastOpenedAt: 10, pageCount: 10, favorite: false, courseId: 'c1' }
    ],
    sessions: [
      { id: 's1', courseId: 'c1', scopeFileIds: ['f1'], lastFileId: 'f1', title: '启发式评估讨论', createdAt: 1, updatedAt: 20 }
    ],
    messages: [
      { id: 'm2', sessionId: 's1', role: 'assistant', content: '识别而非回忆减少记忆负担', createdAt: 15, status: 'done', fileId: 'f1', page: 1 }
    ],
    notes: [
      { id: 'n1', courseId: 'c1', title: '第四讲笔记', body: '内容 [来源](csref:l1) [关联](csref:l3)', refs: [], createdAt: 1, updatedAt: 30 },
      { id: 'n2', courseId: 'c1', title: '认知负荷专题', body: '参考笔记', refs: [], createdAt: 1, updatedAt: 25 }
    ],
    annotations: [
      { id: 'ann1', resourceId: 'res-doc-1', anchorId: 'a-doc-1', kind: 'highlight', style: { color: '#d9c48f' }, createdAt: 1, updatedAt: 1 }
    ],
    resources: {
      'res-doc-1': { id: 'res-doc-1', kind: 'document', sourceId: 'f1', title: '第04讲_启发式评估.pdf', revision: 'h1', createdAt: 1, updatedAt: 1, availability: 'available' },
      'res-conv-1': { id: 'res-conv-1', kind: 'conversation', sourceId: 's1', title: '启发式评估讨论', revision: '1', createdAt: 1, updatedAt: 1, availability: 'available' },
      'res-note-1': { id: 'res-note-1', kind: 'note', sourceId: 'n1', title: '第四讲笔记', revision: '1', createdAt: 1, updatedAt: 1, availability: 'available' },
      'res-note-2': { id: 'res-note-2', kind: 'note', sourceId: 'n2', title: '认知负荷专题', revision: '1', createdAt: 1, updatedAt: 1, availability: 'available' }
    },
    anchors: {
      'a-n1-b1': { id: 'a-n1-b1', resourceId: 'res-note-1', origin: { revision: '1', selector: { type: 'note-block', blockId: 'b1' } }, accepted: { revision: '1', selector: { type: 'note-block', blockId: 'b1' } }, createdAt: 1, updatedAt: 1 },
      'a-doc-1': { id: 'a-doc-1', resourceId: 'res-doc-1', origin: { revision: 'h1', selector: { type: 'document-text', page: 1, quote: { exact: '识别而非回忆' } } }, accepted: { revision: 'h1', selector: { type: 'document-text', page: 1, quote: { exact: '识别而非回忆' } } }, createdAt: 1, updatedAt: 1 },
      'a-msg-2': { id: 'a-msg-2', resourceId: 'res-conv-1', origin: { revision: '1', selector: { type: 'message', messageId: 'm2', quote: { exact: '识别而非回忆减少记忆负担' } } }, accepted: { revision: '1', selector: { type: 'message', messageId: 'm2', quote: { exact: '识别而非回忆减少记忆负担' } } }, createdAt: 1, updatedAt: 1 },
      'a-n2-root': { id: 'a-n2-root', resourceId: 'res-note-2', origin: { revision: '1', selector: { type: 'resource' } }, accepted: { revision: '1', selector: { type: 'resource' } }, createdAt: 1, updatedAt: 1 }
    },
    links: {
      l1: { id: 'l1', fromAnchorId: 'a-n1-b1', toAnchorId: 'a-doc-1', relation: 'quotes', createdAt: 10 },
      l2: { id: 'l2', fromAnchorId: 'a-n1-b1', toAnchorId: 'a-msg-2', relation: 'derived_from', createdAt: 11 },
      l3: { id: 'l3', fromAnchorId: 'a-n1-b1', toAnchorId: 'a-n2-root', relation: 'references', createdAt: 12 }
    }
  }
}

test('relationsForDocument aggregates sessions, citing notes and annotation counts', () => {
  const graph = sampleGraph()
  const rel = relationsForDocument('f1', graph)
  assert.equal(rel.sessions.length, 1)
  assert.equal(rel.notes.length, 1)
  assert.equal(rel.notes[0].note.id, 'n1')
  assert.equal(rel.notes[0].items[0].page, 1)
  assert.equal(rel.annotationCount, 1)

  const summary = fileRelationSummary('f1', graph)
  assert.deepEqual(summary, { sessionCount: 1, noteCount: 1, annotationCount: 1 })
})

test('relationsForNote computes both outgoing links and note-to-note backlinks', () => {
  const graph = sampleGraph()
  const rel1 = relationsForNote('n1', graph)
  assert.equal(rel1.outgoing.length, 3)
  assert.deepEqual(
    rel1.outgoing.map((o) => o.targetKind).sort(),
    ['conversation', 'document', 'note']
  )

  const rel2 = relationsForNote('n2', graph)
  assert.equal(rel2.backlinks.length, 1)
  assert.equal(rel2.backlinks[0].sourceId, 'n1')
  assert.equal(rel2.backlinks[0].blockId, 'b1')
})

test('notesLinkedToMessage finds notes that captured an AI answer', () => {
  const graph = sampleGraph()
  const badges = notesLinkedToMessage('m2', graph)
  assert.equal(badges.length, 1)
  assert.equal(badges[0].noteId, 'n1')
  assert.equal(badges[0].title, '第四讲笔记')
})
