import type { ChatMessage, Session } from '../types'
import type { Anchor, ContentLink } from '../shared/contracts/content'
import type { Annotation } from '../shared/contracts/reader'
import type { LinkedNoteRef } from '../shared/services/relations'
import type { NoteBlock } from '../notes/contracts'

export interface ReaderBacklink {
  noteId: string
  title: string
  blockId?: string
  linkId?: string
  annotationId?: string
  page?: number
  quote?: string
  excerpt?: string
}

export function readerBacklinks (
  entries: LinkedNoteRef[], links: Record<string, ContentLink>, anchors: Record<string, Anchor>,
  blocksByNote: Record<string, NoteBlock[]>
): ReaderBacklink[] {
  const rows: ReaderBacklink[] = []
  for (const { note, items } of entries) {
    const blocks = blocksByNote[note.id] ?? []
    const title = note.title || '未命名笔记'
    if (!items.length) rows.push({ noteId: note.id, title })
    for (const item of items) {
      const link = item.linkId && links[item.linkId]
      const target = link ? anchors[link.toAnchorId]?.accepted.selector : undefined
      const annotationId = target && 'annotationId' in target ? target.annotationId : undefined
      // When the original block was split, the inline source still identifies the passage.
      const block = blocks.find(b => b.blockId === item.blockId) ??
        (item.linkId ? blocks.find(b => b.text.includes('csref:' + item.linkId + ')')) : undefined)
      rows.push({
        noteId: note.id, title, annotationId, linkId: item.linkId, page: item.page,
        quote: item.quote, blockId: block?.blockId ?? item.blockId, excerpt: block?.text
      })
    }
  }
  return rows
}

export function forAnnotation (rows: ReaderBacklink[], annotation: Annotation, anchor?: Anchor) {
  const selector = anchor?.accepted.selector
  if (selector?.type !== 'document-text' && selector?.type !== 'document-region') return []
  const quote = selector.type === 'document-text' ? selector.quote.exact : annotation.body
  // Old captures only recorded page and quote. Preserve operators in code/expressions.
  return rows.filter(row => row.annotationId
    ? row.annotationId === annotation.id
    : row.page === selector.page && !!quote?.trim() && row.quote?.trim() === quote.trim())
}

export interface AnnotationTurn {
  annotationId: string
  sessionId: string
  messageId: string
  question: string
  createdAt: number
}

/** Use the two ends of an explicit turn. Never infer the origin from page context. */
export function annotationTurns (messages: ChatMessage[], sessions: Session[]) {
  const active = new Set(sessions.filter(session => !session.archivedAt).map(session => session.id))
  const byId = new Map(messages.map(message => [message.id, message]))
  const byAnnotation = new Map<string, AnnotationTurn[]>()
  for (const answer of messages) {
    const { originAnnotationId: id, questionMessageId, sessionId } = answer
    if (!id || !questionMessageId || !active.has(sessionId) || answer.role !== 'assistant') continue
    if ((answer.status !== 'done' && answer.status !== 'stopped') || !answer.content.trim()) continue
    const prompt = byId.get(questionMessageId)
    if (prompt?.role !== 'user' || prompt.sessionId !== sessionId || prompt.originAnnotationId !== id) continue
    const rows = byAnnotation.get(id) ?? []
    rows.push({ annotationId: id, sessionId, messageId: answer.id, question: prompt.content, createdAt: prompt.createdAt })
    byAnnotation.set(id, rows)
  }
  for (const rows of byAnnotation.values()) rows.sort((a, b) => b.createdAt - a.createdAt)
  return byAnnotation
}
