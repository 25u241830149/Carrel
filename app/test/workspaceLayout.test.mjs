import test from 'node:test'
import assert from 'node:assert/strict'
import {
  PANE_COLLAPSED_SIZE,
  PANE_DEFAULT_SIZES,
  PANE_MIN_SIZE,
  collapsePaneLayout,
  expandPaneLayout
} from '../src/lib/workspaceLayout.ts'

const sum = (t) => Math.round((t[0] + t[1] + t[2]) * 100) / 100

test('collapsing a pane only transfers width to expanded siblings', () => {
  const afterReader = collapsePaneLayout([46, 28, 26], { reader: false, ai: false, notes: false }, 'reader')
  assert.ok(afterReader)
  assert.equal(afterReader[0], PANE_COLLAPSED_SIZE)
  assert.ok(afterReader[1] > 28 && afterReader[2] > 26)
  assert.equal(sum(afterReader), 100)

  // With reader already collapsed, collapsing ai must keep reader collapsed.
  const afterAi = collapsePaneLayout(afterReader, { reader: true, ai: false, notes: false }, 'ai')
  assert.ok(afterAi)
  assert.equal(afterAi[0], PANE_COLLAPSED_SIZE)
  assert.equal(afterAi[1], PANE_COLLAPSED_SIZE)
  assert.equal(afterAi[2], 95.2)
  assert.equal(sum(afterAi), 100)

  // With notes collapsed, collapsing ai must keep notes collapsed.
  const afterAiNotesClosed = collapsePaneLayout([50, 47.6, PANE_COLLAPSED_SIZE], { reader: false, ai: false, notes: true }, 'ai')
  assert.ok(afterAiNotesClosed)
  assert.equal(afterAiNotesClosed[2], PANE_COLLAPSED_SIZE)
  assert.equal(afterAiNotesClosed[1], PANE_COLLAPSED_SIZE)
  assert.equal(afterAiNotesClosed[0], 95.2)

  // With ai collapsed, collapsing notes must keep ai collapsed.
  const afterNotesAiClosed = collapsePaneLayout([60, PANE_COLLAPSED_SIZE, 37.6], { reader: false, ai: true, notes: false }, 'notes')
  assert.ok(afterNotesAiClosed)
  assert.equal(afterNotesAiClosed[1], PANE_COLLAPSED_SIZE)
  assert.equal(afterNotesAiClosed[2], PANE_COLLAPSED_SIZE)
  assert.equal(afterNotesAiClosed[0], 95.2)
})

test('collapsing the last expanded pane is blocked', () => {
  assert.equal(
    collapsePaneLayout([PANE_COLLAPSED_SIZE, 95.2, PANE_COLLAPSED_SIZE], { reader: true, ai: false, notes: true }, 'ai'),
    null
  )
})

test('expanding a collapsed pane never expands another collapsed sibling', () => {
  const next = expandPaneLayout(
    [PANE_COLLAPSED_SIZE, PANE_COLLAPSED_SIZE, 95.2],
    { reader: true, ai: true, notes: false },
    PANE_DEFAULT_SIZES,
    'reader'
  )
  assert.ok(next)
  assert.equal(next[1], PANE_COLLAPSED_SIZE)
  assert.ok(next[0] >= PANE_MIN_SIZE)
  assert.ok(next[2] >= PANE_MIN_SIZE)
  assert.equal(sum(next), 100)
})
