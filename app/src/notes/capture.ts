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

const MARKER = /[ \t]*(\[\[\s*(?:c\d+|(?:d\d+\s*[:：]\s*)?p\s*\d+)\s*\]\])/gi

function normalize (marker: string) {
  return marker.replace(/\s+/g, '').replace('：', ':').toLowerCase()
}

export function citationMarkers (content: string) {
  return Array.from(content.matchAll(MARKER), match => normalize(match[1]))
}

export function stripCiteMarkers (text: string): string {
  return stripCiteLines(text).replace(MARKER, '').trim()
}

export function sourceGroups (candidates: NoteSourceCandidate[]) {
  const groups = new Map<string, number[]>()
  candidates.forEach(({ resourceId, selector }, i) => {
    const key = selector.type === 'document-text' ? 'page:' + resourceId + ':' + selector.page : 'single:' + i
    const group = groups.get(key)
    if (group) group.push(i)
    else groups.set(key, [i])
  })
  return [...groups.values()]
}

function matchesMarker (candidate: NoteSourceCandidate, raw: string, docs?: Record<string, string | undefined>) {
  const marker = normalize(raw)
  if (candidate.markers) return candidate.markers.includes(marker)
  // Legacy callers without an answer index may resolve a unique page only.
  const page = marker.match(/^\[\[(?:(d\d+):)?p(\d+)\]\]$/)
  return page && candidate.selector.type === 'document-text' && candidate.selector.page === Number(page[2]) &&
    (!page[1] || docs?.[page[1].toUpperCase()] === candidate.resourceId)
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
  const usedResPages = new Set<string>()
  let inlineCount = 0
  const withInline = cleaned.replace(MARKER, (match, marker: string) => {
    // Resolve against all original candidates before filtering. Deselecting A
    // must never move its inline marker onto B just because they share a page.
    const matches = input.candidates.filter(candidate => matchesMarker(candidate, marker, input.docKeyToResourceId))
    const source = matches.length === 1 ? matches[0] : undefined
    if (!source?.selected || source.selector.type !== 'document-text') return ''
    const page = source.selector.page
    usedResPages.add(source.resourceId + ':' + page)
    inlineCount++
    const title = /d\d+/i.test(marker) ? input.resourceTitles?.[source.resourceId] : undefined
    const label = source.citationNumber ? '〔' + source.citationNumber + '〕'
      : (title ? shortTitle(title) + ' · ' : '') + '第 ' + page + ' 页'
    return (match.startsWith('[') ? '' : ' ') + '[' + label + '](csref:NEW' + (selected.indexOf(source) + 1) + ')'
  }).trim()

  // Append only selected document sources whose (resource, page) did not appear inline (deduplicated).
  const fallbackSeen = new Set<string>()
  const fallbackLines: string[] = []
  selected.forEach((candidate, index) => {
    if (candidate.selector.type !== 'document-text') return
    const page = candidate.selector.page
    const key = `${candidate.resourceId}:${page}`
    if (usedResPages.has(key)) return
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
