import test from 'node:test'
import assert from 'node:assert/strict'
import { readerBacklinks, forAnnotation } from '../src/reader/backlinks.ts'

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
