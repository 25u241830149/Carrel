// Bidirectional relation queries across Documents, Conversations, and Notes.
// Combines persisted ContentLinks (single source of truth) with legacy NoteRefs
// so every file, chat message, and note knows both outgoing sources and backlinks.

import type { Anchor, ContentLink, Resource } from '../contracts/content'
import type { Annotation } from '../contracts/reader'
import type { ChatMessage, FileRec, Note, Session } from '../../types'

export interface RelationGraphState {
  files: FileRec[]
  sessions: Session[]
  messages: ChatMessage[]
  notes: Note[]
  annotations: Annotation[]
  resources: Record<string, Resource>
  anchors: Record<string, Anchor>
  links: Record<string, ContentLink>
}

export interface LinkedNoteRef {
  note: Note
  items: Array<{
    linkId?: string
    page?: number
    quote?: string
    blockId?: string
    relation: string
  }>
}

export interface DocumentRelations {
  sessions: Session[]
  notes: LinkedNoteRef[]
  annotationCount: number
}

export interface OutgoingLinkItem {
  linkId: string
  targetKind: 'document' | 'conversation' | 'note'
  targetSourceId: string
  label: string
  quote?: string
  page?: number
  messageId?: string
  blockId?: string
}

export interface BacklinkItem {
  linkId: string
  sourceKind: 'note' | 'conversation' | 'document'
  sourceId: string
  title: string
  quote?: string
  blockId?: string
  messageId?: string
}

export interface NoteRelations {
  outgoing: OutgoingLinkItem[]
  backlinks: BacklinkItem[]
}

export interface MessageNoteBadge {
  noteId: string
  title: string
  blockId?: string
  linkId: string
}

function findResource (
  resources: Record<string, Resource>,
  kind: Resource['kind'],
  sourceId: string
): Resource | undefined {
  return Object.values(resources).find((r) => r.kind === kind && r.sourceId === sourceId)
}

function quoteOf (anchor: Anchor | undefined): string | undefined {
  if (!anchor) return undefined
  const sel = anchor.accepted.selector
  if ('quote' in sel && sel.quote?.exact) return sel.quote.exact
  return anchor.snapshot?.text
}

function pageOf (anchor: Anchor | undefined): number | undefined {
  if (!anchor) return undefined
  const sel = anchor.accepted.selector
  if (sel.type === 'document-text' || sel.type === 'document-region') return sel.page
  return undefined
}

function blockIdOf (anchor: Anchor | undefined): string | undefined {
  if (!anchor) return undefined
  const sel = anchor.accepted.selector
  return sel.type === 'note-block' ? sel.blockId : undefined
}

function messageIdOf (anchor: Anchor | undefined): string | undefined {
  if (!anchor) return undefined
  const sel = anchor.accepted.selector
  return sel.type === 'message' ? sel.messageId : undefined
}

export function relationsForDocument (fileId: string, state: RelationGraphState): DocumentRelations {
  const sessions = state.sessions
    .filter((s) => !s.archivedAt && s.scopeFileIds.includes(fileId))
    .sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || b.updatedAt - a.updatedAt)

  const docRes = findResource(state.resources, 'document', fileId)
  const noteMap = new Map<string, LinkedNoteRef>()
  const ensureEntry = (note: Note): LinkedNoteRef => {
    let entry = noteMap.get(note.id)
    if (!entry) {
      entry = { note, items: [] }
      noteMap.set(note.id, entry)
    }
    return entry
  }

  // 1. Links whose target anchor belongs to this document resource
  if (docRes) {
    for (const link of Object.values(state.links)) {
      const toAnchor = state.anchors[link.toAnchorId]
      const fromAnchor = state.anchors[link.fromAnchorId]
      if (!toAnchor || toAnchor.resourceId !== docRes.id) continue
      const fromRes = fromAnchor ? state.resources[fromAnchor.resourceId] : undefined
      if (fromRes?.kind === 'note') {
        const note = state.notes.find((n) => n.id === fromRes.sourceId)
        if (!note) continue
        ensureEntry(note).items.push({
          linkId: link.id,
          page: pageOf(toAnchor),
          quote: quoteOf(toAnchor),
          blockId: blockIdOf(fromAnchor),
          relation: link.relation
        })
      }
    }
  }

  // 2. Legacy note.refs + note.origin pointing at this file
  for (const note of state.notes) {
    const matchingRefs = note.refs.filter((r) => r.fileId === fileId)
    for (const ref of matchingRefs) {
      const entry = ensureEntry(note)
      if (!entry.items.some((item) => item.linkId === ref.id)) {
        entry.items.push({
          linkId: ref.id,
          page: ref.page,
          quote: ref.quote,
          relation: 'quotes'
        })
      }
    }
    if (note.origin?.fileId === fileId) {
      ensureEntry(note)
    }
  }

  const annotationCount = docRes
    ? state.annotations.filter((a) => a.resourceId === docRes.id).length
    : 0

  const notes = Array.from(noteMap.values()).sort((a, b) => b.note.updatedAt - a.note.updatedAt)
  return { sessions, notes, annotationCount }
}

export function relationsForNote (noteId: string, state: RelationGraphState): NoteRelations {
  const note = state.notes.find((n) => n.id === noteId)
  const noteRes = findResource(state.resources, 'note', noteId)
  const outgoing: OutgoingLinkItem[] = []
  const backlinks: BacklinkItem[] = []
  const seenOut = new Set<string>()
  const seenBack = new Set<string>()

  if (noteRes) {
    for (const link of Object.values(state.links)) {
      const fromAnchor = state.anchors[link.fromAnchorId]
      const toAnchor = state.anchors[link.toAnchorId]
      if (!fromAnchor || !toAnchor) continue

      // Outgoing from this note
      if (fromAnchor.resourceId === noteRes.id) {
        const toRes = state.resources[toAnchor.resourceId]
        if (!toRes) continue
        if (toRes.kind === 'note' && toRes.sourceId === noteId) continue
        const targetTitle =
          toRes.kind === 'document'
            ? state.files.find((f) => f.id === toRes.sourceId)?.name ?? toRes.title
            : toRes.kind === 'note'
              ? state.notes.find((n) => n.id === toRes.sourceId)?.title ?? toRes.title
              : state.sessions.find((s) => s.id === toRes.sourceId)?.title ?? toRes.title
        const page = pageOf(toAnchor)
        const label = page ? `${targetTitle} · 第 ${page} 页` : targetTitle
        seenOut.add(link.id)
        outgoing.push({
          linkId: link.id,
          targetKind: toRes.kind,
          targetSourceId: toRes.sourceId,
          label,
          quote: quoteOf(toAnchor),
          page,
          messageId: messageIdOf(toAnchor),
          blockId: blockIdOf(toAnchor)
        })
      }

      // Incoming backlinks pointing TO this note
      if (toAnchor.resourceId === noteRes.id) {
        const fromRes = state.resources[fromAnchor.resourceId]
        if (!fromRes) continue
        if (fromRes.kind === 'note' && fromRes.sourceId === noteId) continue
        const key = `${fromRes.kind}:${fromRes.sourceId}:${link.id}`
        if (seenBack.has(key)) continue
        seenBack.add(key)
        const title =
          fromRes.kind === 'note'
            ? state.notes.find((n) => n.id === fromRes.sourceId)?.title ?? fromRes.title
            : fromRes.kind === 'conversation'
              ? state.sessions.find((s) => s.id === fromRes.sourceId)?.title ?? fromRes.title
              : state.files.find((f) => f.id === fromRes.sourceId)?.name ?? fromRes.title
        backlinks.push({
          linkId: link.id,
          sourceKind: fromRes.kind,
          sourceId: fromRes.sourceId,
          title: title || '未命名',
          quote: quoteOf(fromAnchor),
          blockId: blockIdOf(fromAnchor),
          messageId: messageIdOf(fromAnchor)
        })
      }
    }
  }

  // Merge legacy note.refs not already represented by ContentLink
  if (note) {
    for (const ref of note.refs) {
      if (seenOut.has(ref.id)) continue
      const file = state.files.find((f) => f.id === ref.fileId)
      outgoing.push({
        linkId: ref.id,
        targetKind: 'document',
        targetSourceId: ref.fileId,
        label: file ? `${file.name} · 第 ${ref.page} 页` : ref.label,
        quote: ref.quote,
        page: ref.page
      })
    }
  }

  return { outgoing, backlinks }
}

export function notesLinkedToMessage (messageId: string, state: RelationGraphState): MessageNoteBadge[] {
  const result: MessageNoteBadge[] = []
  const seen = new Set<string>()
  for (const link of Object.values(state.links)) {
    const toAnchor = state.anchors[link.toAnchorId]
    if (!toAnchor || toAnchor.accepted.selector.type !== 'message') continue
    if (toAnchor.accepted.selector.messageId !== messageId) continue
    const fromAnchor = state.anchors[link.fromAnchorId]
    const fromRes = fromAnchor ? state.resources[fromAnchor.resourceId] : undefined
    if (fromRes?.kind !== 'note') continue
    const note = state.notes.find((n) => n.id === fromRes.sourceId)
    if (!note || seen.has(note.id)) continue
    seen.add(note.id)
    result.push({
      noteId: note.id,
      title: note.title || '未命名笔记',
      blockId: blockIdOf(fromAnchor),
      linkId: link.id
    })
  }
  return result
}

export function fileRelationSummary (fileId: string, state: RelationGraphState): {
  sessionCount: number
  noteCount: number
  annotationCount: number
} {
  const rel = relationsForDocument(fileId, state)
  return {
    sessionCount: rel.sessions.length,
    noteCount: rel.notes.length,
    annotationCount: rel.annotationCount
  }
}
