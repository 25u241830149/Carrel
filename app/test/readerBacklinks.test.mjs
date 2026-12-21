import test from 'node:test'
import assert from 'node:assert/strict'
import { readerBacklinks, forAnnotation, annotationTurns } from '../src/reader/backlinks.ts'

test('annotation captures retain separate identities and can be found again after a block split', () => {
  const selector = { type: 'document-region', page: 2, annotationId: 'area1' }
  const anchor = { accepted: { selector } }
  const entries = [{ note: { id: 'n', title: '笔记' }, items: [{ linkId: 'L', blockId: 'old', page: 2 }] }]
  const rows = readerBacklinks(entries, { L: { toAnchorId: 'a' } }, { a: anchor },
    { n: [{ text: '[区域](csref:L)', blockId: 'fresh' }] })
  assert.equal(forAnnotation(rows, { id: 'area1' }, anchor)[0].blockId, 'fresh')
  assert.deepEqual(forAnnotation(rows, { id: 'area2' }, anchor), [])
})

test('old quotes from a different page or with different operators do not match', () => {
  const anchor = { accepted: { selector: { type: 'document-text', page: 1, quote: { exact: 'x > 0' } } } }
  const rows = [{ page: 1, quote: 'x > 0' }, { page: 2, quote: 'x > 0' }, { page: 1, quote: 'x < 0' }]
  assert.deepEqual(forAnnotation(rows, { id: 'A' }, anchor), [rows[0]])
})

test('annotation turns pair explicit questions across sessions and exclude passive context and failed requests', () => {
  const prompt = { id: 'p', role: 'user', sessionId: 's', originAnnotationId: 'a', content: '问一', createdAt: 1 }
  const answer = { id: 'a1', role: 'assistant', sessionId: 's', originAnnotationId: 'a',
    questionMessageId: 'p', status: 'done', content: '回答', evidence: { annotations: 'a,b,c,d,e' } }
  const messages = [
    prompt, answer,
    { ...answer, id: 'busy', status: 'streaming' }, { ...answer, id: 'bad', status: 'error' },
    { ...answer, id: 'other', originAnnotationId: 'b' }, { ...answer, id: 'wrong', sessionId: 's2' },
    { ...prompt, id: 'p2', content: '问二', sessionId: 's2', createdAt: 2 },
    { ...answer, id: 'a2', questionMessageId: 'p2', sessionId: 's2' },
    { ...prompt, id: 'pending' }
  ]
  const turns = annotationTurns(messages, [{ id: 's' }, { id: 's2' }])
  assert.deepEqual([...turns.keys()], ['a'])
  assert.deepEqual(turns.get('a').map(t => [t.messageId, t.question]), [['a2', '问二'], ['a1', '问一']])
  assert.equal(annotationTurns(messages, [{ id: 's', archivedAt: 3 }]).size, 0)
})
