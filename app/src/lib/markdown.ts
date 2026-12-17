import MarkdownIt from 'markdown-it'
import type { Citation, DocManifestEntry } from '../types'
import { stripCiteLines } from './verify.ts'

export const md = new MarkdownIt({ html: false, linkify: true, breaks: true })

const defaultLinkOpen = md.renderer.rules.link_open ??
  ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options))

// Note references use `[第五讲.pdf · 第 8 页](csref:<refId>)` so the markdown
// stays plain text and every reference still points at a stored anchor.
md.renderer.rules.link_open = (tokens, idx, options, env, self) => {
  const href = tokens[idx].attrGet('href') || ''
  if (href.startsWith('csref:')) {
    const linkId = href.slice(6)
    tokens[idx].attrSet('href', '#')
    tokens[idx].attrSet('data-ref', linkId)
    tokens[idx].attrSet('class', 'ref-link')
    // >>> integration:note-capture-editing
    // The note module resolves link status; markdown stays a pure renderer.
    const status = (env as { csref?: (id: string) => { status: string; title: string } } | undefined)
      ?.csref?.(linkId)
    if (status) {
      tokens[idx].attrSet('data-status', status.status)
      tokens[idx].attrSet('title', status.title)
      tokens[idx].attrJoin('class', `is-${status.status}`)
    }
    // <<< integration:note-capture-editing
  }
  return defaultLinkOpen(tokens, idx, options, env, self)
}

export function escapeHtml (value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string))
}

function shortDocName (name: string): string {
  const base = name.replace(/\.[^.]+$/, '').trim()
  return base.length > 10 ? `${base.slice(0, 10)}…` : base
}

function chip (
  page: number,
  citation: Citation | undefined,
  docKey?: string,
  docEntry?: DocManifestEntry
): string {
  const fileId = citation?.fileId ?? docEntry?.fileId ?? ''
  const docLabel = docEntry
    ? `${shortDocName(docEntry.fileName)} · 第 ${page} 页`
    : docKey
      ? `${docKey} · 第 ${page} 页`
      : `第 ${page} 页`
  const attrs = [
    `data-page="${page}"`,
    docKey ? `data-doc="${escapeHtml(docKey)}"` : '',
    fileId ? `data-file-id="${escapeHtml(fileId)}"` : ''
  ].filter(Boolean).join(' ')

  if (citation?.verified) {
    const tip = docEntry ? `《${docEntry.fileName}》第 ${page} 页：${citation.quote}` : citation.quote
    return `<button class="cite is-verified" ${attrs} title="${escapeHtml(tip)}">${escapeHtml(docLabel)}</button>`
  }
  return `<button class="cite is-unverified" ${attrs} title="回答提到了${escapeHtml(docLabel)}，但没有可核实的原文摘录">${escapeHtml(docLabel)}</button>`
}

export function renderAnswer (
  text: string,
  citations: Citation[] = [],
  docRegistry: DocManifestEntry[] = []
): string {
  const html = md.render(stripCiteLines(text))
  const byKey = new Map(docRegistry.map((d) => [d.docKey.toUpperCase(), d]))
  const showDocPrefix = docRegistry.length > 1

  return html.replace(/\[\[\s*(?:([dD]\d+)\s*[:：]\s*)?p\s*(\d+)\s*\]\]/gi, (_match, rawKey: string | undefined, rawPage: string) => {
    const page = Number(rawPage)
    const docKey = rawKey?.toUpperCase()
    const docEntry = docKey ? byKey.get(docKey) : undefined
    const matched = docKey
      ? citations.find((c) => c.page === page && (c.docKey?.toUpperCase() === docKey || (docEntry && c.fileId === docEntry.fileId)))
      : citations.find((c) => c.page === page)
    return chip(page, matched, showDocPrefix ? docKey : undefined, showDocPrefix ? docEntry : undefined)
  })
}

export function renderNote (body: string, env?: Record<string, unknown>): string {
  return md.render(body, env)
}
