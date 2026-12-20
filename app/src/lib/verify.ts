import type { Citation } from '../types'

/**
 * Quote verification. The model proposes `@cite <page> | <quote>` lines; a
 * citation only becomes clickable evidence when the quote is found verbatim in
 * the page text we extracted ourselves. Ignore prose punctuation and whitespace
 * so that full-width/half-width drift does not break a real match.
 */
export function normalize (input: string): string {
  return input
    .normalize('NFKC')
    .toLowerCase()
    // Treat operators as content. Dropping them makes a == b match a != b.
    .replace(/[\s\p{P}]/gu, char => '!%&*+-/:?@_#\\'.includes(char) ? char : '')
}

// Verification needs stricter matching than search for formulas and source code.
function evidenceText (input: string): string {
  return input.normalize('NFC').replace(/[\s，。；、“”‘’]/gu, '')
}

export interface ParsedAnswer {
  content: string
  citations: Citation[]
}

export interface MultiDocPages {
  docKey: string
  fileId: string
  pages: string[]
}

// Supports both `@cite 3 | …`, `@cite p3 | …`, and multi-doc `@cite D2:12 | …` / `@cite D2:p12 | …`.
const CITE_LINE = /^[ \t]*(?:[-*+][ \t]+)?@cite[ \t]+(?:([dD]\d+)[ \t]*[:：][ \t]*)?(?:第[ \t]*)?[pP]?[ \t]*(\d+)[ \t]*页?[ \t]*[|｜][ \t]*(.+?)[ \t]*$/gim

// Any line that opens with `@cite` is ledger, parsed or not: the reader never
// sees these lines, so a malformed one cannot leak into the answer.
const CITE_ANY_LINE = /^[ \t]*(?:[-*+][ \t]+|>[ \t]*)*@cite\b[^\n]*$/gim

export function parseAnswer (raw: string, pages: string[]): ParsedAnswer {
  const citations: Citation[] = []
  const seen = new Set<string>()

  for (const match of raw.matchAll(CITE_LINE)) {
    const page = Number(match[2])
    const quote = match[3].trim().replace(/^[「“"']|[」”"']$/g, '')
    if (!quote || quote.length < 4) continue
    const found = locateQuote(quote, pages, page)
    if (!found) continue
    const key = `${found.page}:${evidenceText(quote)}`
    if (seen.has(key)) continue
    seen.add(key)
    citations.push({
      page: found.page,
      quote,
      verified: true,
      corrected: found.page !== page
    })
  }

  const content = stripCiteLines(raw)
    .replace(/^[ \t]*(引用原文|来源清单|参考来源|引用清单)[ \t]*[:：]?[ \t]*$/gim, '')
    .trim()

  return { content, citations }
}

/**
 * Multi-document quote verification. Resolves both `@cite D2:12 | quote` and
 * legacy `@cite 12 | quote` against all scoped documents, preferring the cited
 * document and page and falling back across documents when a quote drifted.
 */
export function parseAnswerMulti (
  raw: string,
  docs: MultiDocPages[],
  defaultFileId?: string
): ParsedAnswer {
  if (docs.length === 0) {
    return parseAnswer(raw, [])
  }
  const byKey = new Map(docs.map((d) => [d.docKey.toUpperCase(), d]))
  const defaultDoc = (defaultFileId ? docs.find((d) => d.fileId === defaultFileId) : undefined) ?? docs[0]

  const citations: Citation[] = []
  const seen = new Set<string>()

  for (const match of raw.matchAll(CITE_LINE)) {
    const rawKey = match[1]?.toUpperCase()
    const page = Number(match[2])
    const quote = match[3].trim().replace(/^[「“"']|[」”"']$/g, '')
    if (!quote || quote.length < 4) continue

    const preferredDoc = (rawKey ? byKey.get(rawKey) : undefined) ?? defaultDoc
    const docOrder: MultiDocPages[] = [
      preferredDoc,
      ...docs.filter((d) => d.fileId !== preferredDoc.fileId)
    ]

    let hit: { doc: MultiDocPages; page: number } | null = null
    for (const doc of docOrder) {
      const found = locateQuote(quote, doc.pages, doc.fileId === preferredDoc.fileId ? page : undefined)
      if (found) {
        hit = { doc, page: found.page }
        break
      }
    }
    if (!hit) continue

    const dedupe = `${hit.doc.fileId}:${hit.page}:${evidenceText(quote)}`
    if (seen.has(dedupe)) continue
    seen.add(dedupe)
    citations.push({
      page: hit.page,
      quote,
      verified: true,
      corrected: hit.page !== page || (Boolean(rawKey) && hit.doc.docKey.toUpperCase() !== rawKey),
      fileId: hit.doc.fileId,
      docKey: hit.doc.docKey
    })
  }

  const content = stripCiteLines(raw)
    .replace(/^[ \t]*(引用原文|来源清单|参考来源|引用清单)[ \t]*[:：]?[ \t]*$/gim, '')
    .trim()

  return { content, citations }
}

/** Drops the `@cite` ledger lines along with the blank lines they leave behind. */
export function stripCiteLines (text: string): string {
  return text
    .replace(CITE_ANY_LINE, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/** Find the page that actually contains the quote. Cited page wins ties. */
export function locateQuote (quote: string, pages: string[], preferredPage?: number): { page: number } | null {
  const needle = evidenceText(quote)
  if (needle.length < 4) return null
  const order: number[] = []
  if (preferredPage && preferredPage >= 1 && preferredPage <= pages.length) order.push(preferredPage)
  for (let i = 1; i <= pages.length; i++) if (i !== preferredPage) order.push(i)
  for (const page of order) {
    if (evidenceText(pages[page - 1] || '').includes(needle)) return { page }
  }
  return null
}

export function stripInlineMarkers (text: string): string {
  return text.replace(/\[\[\s*(?:[dD]\d+\s*[:：]\s*)?p\s*(\d+)\s*\]\]/gi, '')
}
