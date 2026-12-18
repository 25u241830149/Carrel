import type { Note, RewriteTarget } from '../types'

// Selecting just a label or part of an id can also break a source link.
export function touchesSourceLink (body: string, start: number, end: number): boolean {
  for (const match of body.matchAll(/\[[^\]]+\]\(csref:[^)\s]+\)|csref:[^)\s]*/g)) {
    if (match.index < end && match.index + match[0].length > start) return true
  }
  return false
}

export function matchesRewriteTarget (
  target: RewriteTarget,
  note: Pick<Note, 'id' | 'body'>,
  mode: RewriteTarget['mode']
): boolean {
  const { noteId, bodySnapshot, start, end, original } = target
  if (noteId !== note.id || mode !== target.mode || bodySnapshot !== note.body) return false
  if (!original.trim() || start < 0 || start >= end) return false
  // ProseMirror uses document positions. Its live document is checked by the editor.
  return mode === 'wysiwyg' || (
    end <= note.body.length && note.body.slice(start, end) === original &&
    !touchesSourceLink(note.body, start, end)
  )
}
