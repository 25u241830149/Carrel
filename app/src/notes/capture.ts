// Capture helpers shared by the reader entry, the notes entry and AI drafts.
// Pure functions only: no React, no store access.

import type { CapturePlacement, NoteBlock, NoteSourceCandidate, WritingPosition } from './contracts'
import { placementFromPosition } from './placement.ts'
import { stripCiteLines } from '../lib/verify.ts'

export interface CaptureSource {
  fileId: string
  fileName: string
  page: number
  text: string
}

/** Removes the `@cite` ledger and the inline `[[pN]]` / `[[D2:pN]]` markers from an AI answer. */
export function stripCiteMarkers (text: string): string {
  return stripCiteLines(text).replace(/[ \t]*\[\[\s*(?:[dD]\d+\s*[:：]\s*)?p\s*\d+\s*\]\]/gi, '').trim()
}

function shortTitle (name: string): string {
  const base = name.replace(/\.[^.]+$/, '').trim()
  return base.length > 10 ? `${base.slice(0, 10)}…` : base
}

/**
 * Converts inline `[[pN]]` and multi-doc `[[D2:pN]]` markers in an AI answer into
 * inline `[第 N 页](csref:NEWk)` / `[简称 · 第 N 页](csref:NEWk)` chips aligned
 * with `selected` candidates (1-based placeholders consumed by
 * `insertService.resolvePlaceholders`). Unverified or unchecked pages are stripped.
 * Only selected document sources that never appeared inline are appended at the end
 * (deduplicated per resource + page), avoiding stacked duplicate chips at the bottom.
 */
export function buildAnswerCaptureMarkdown (input: {
  content: string
  candidates: NoteSourceCandidate[]
  resourceTitles?: Record<string, string | undefined>
  /** Optional mapping from uppercase docKey (e.g. `D2`) to document resourceId. */
  docKeyToResourceId?: Record<string, string | undefined>
  fallbackMessageLabel?: string
}): string {
  const cleaned = stripCiteLines(input.content).trim()
  if (!cleaned) return ''

  const selected = input.candidates.filter((candidate) => candidate.selected)
  const docIndicesByPage = new Map<number, number[]>()
  const docIndicesByResPage = new Map<string, number[]>()
  selected.forEach((candidate, index) => {
    if (candidate.selector.type !== 'document-text') return
    const page = candidate.selector.page
    const list = docIndicesByPage.get(page) ?? []
    list.push(index + 1)
    docIndicesByPage.set(page, list)

    const rpKey = `${candidate.resourceId}:${page}`
    const rpList = docIndicesByResPage.get(rpKey) ?? []
    rpList.push(index + 1)
    docIndicesByResPage.set(rpKey, rpList)
  })

  const keyCursor = new Map<string, number>()
  const usedResPages = new Set<string>()
  const usedPages = new Set<number>()
  let inlineCount = 0

  const withInline = cleaned.replace(
    /([ \t]*)\[\[\s*(?:([dD]\d+)\s*[:：]\s*)?p\s*(\d+)\s*\]\]/gi,
    (_match, leadingSpace: string, rawKey: string | undefined, rawPage: string) => {
      const page = Number(rawPage)
      const docKey = rawKey?.toUpperCase()
      const mappedResId = docKey ? input.docKeyToResourceId?.[docKey] : undefined
      const bucketKey = mappedResId ? `${mappedResId}:${page}` : `p:${page}`
      // A deselected document must not silently borrow another document's page.
      if (docKey && !mappedResId) return ''
      const list = mappedResId ? docIndicesByResPage.get(bucketKey) : docIndicesByPage.get(page)
      if (!list || list.length === 0) return ''
      const pos = keyCursor.get(bucketKey) ?? 0
      const placeholderIndex = list[Math.min(pos, list.length - 1)]
      keyCursor.set(bucketKey, pos + 1)

      const matchedCand = selected[placeholderIndex - 1]
      if (matchedCand) usedResPages.add(`${matchedCand.resourceId}:${page}`)
      usedPages.add(page)
      inlineCount += 1

      const space = leadingSpace ? ' ' : ''
      const title = docKey && mappedResId ? input.resourceTitles?.[mappedResId] : undefined
      const chipText = title ? `${shortTitle(title)} · 第 ${page} 页` : `第 ${page} 页`
      return `${space}[${chipText}](csref:NEW${placeholderIndex})`
    }
  ).trim()

  // Append only selected document sources whose (resource, page) did not appear inline (deduplicated).
  const fallbackSeen = new Set<string>()
  const fallbackLines: string[] = []
  selected.forEach((candidate, index) => {
    if (candidate.selector.type !== 'document-text') return
    const page = candidate.selector.page
    const key = `${candidate.resourceId}:${page}`
    if (usedResPages.has(key) || (!input.docKeyToResourceId && usedPages.has(page))) return
    if (fallbackSeen.has(key)) return
    fallbackSeen.add(key)
    const title = input.resourceTitles?.[candidate.resourceId] ?? '资料'
    fallbackLines.push(`[来源：${title} · 第 ${page} 页](csref:NEW${index + 1})`)
  })

  if (fallbackLines.length > 0) {
    return `${withInline}\n\n${fallbackLines.join('\n')}`
  }

  // When no document citation was placed inline or appended, optionally attach the message link.
  if (inlineCount === 0 && input.fallbackMessageLabel) {
    const msgIndex = selected.findIndex((candidate) => candidate.selector.type === 'message')
    if (msgIndex >= 0) {
      return `${withInline}\n\n[来源：${input.fallbackMessageLabel}](csref:NEW${msgIndex + 1})`
    }
  }

  return withInline
}

export function sourceLabel (fileName: string, page: number): string {
  return `${fileName} · 第 ${page} 页`
}

/** Quote block plus an optional inline `csref:` source line. */
export function buildCaptureMarkdown (input: {
  quote: string
  label?: string
  withSource: boolean
}): string {
  const quote = input.quote.trim()
  const quoted = quote
    .split('\n')
    .map((line) => (line.trim() ? `> ${line}` : '>'))
    .join('\n')
  if (!input.withSource || !input.label) return quoted
  return `${quoted}\n\n[来源：${input.label}](csref:NEW)`
}

export function captureTargetNoteId (
  notes: Array<{ id: string }>,
  activeNoteId: string | null,
  rememberedNoteId: string | null
): string | null {
  const remembered = rememberedNoteId && notes.some((note) => note.id === rememberedNoteId)
    ? rememberedNoteId
    : null
  if (remembered) return remembered
  if (activeNoteId && notes.some((note) => note.id === activeNoteId)) return activeNoteId
  return notes[0]?.id ?? null
}

/** Placement implied by the note's last persisted writing position. */
export function capturePlacement (
  position: WritingPosition | undefined,
  blocks: NoteBlock[]
): CapturePlacement {
  return placementFromPosition(position, blocks)
}

/** One candidate per verified citation, all `derived_from` by default. */
export function draftCandidates (
  citations: Array<{ page: number; quote: string; verified: boolean }> | undefined
): Array<{ page: number; quote: string }> {
  return (citations ?? []).filter((citation) => citation.verified)
}

export function sourceCandidate (
  resourceId: string,
  selector: NoteSourceCandidate['selector'],
  relation: NoteSourceCandidate['relation'],
  selected = true
): NoteSourceCandidate {
  return { resourceId, selector, relation, selected }
}
