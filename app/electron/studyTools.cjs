'use strict'
// Strictly read-only, whitelist-scoped study tools executed inside Electron main.
// Never accepts arbitrary filesystem paths: every read must match `toolScope.docs`
// or `toolScope.notes` explicitly authorized by the active session.

const MAX_SEARCH_RESULTS = 6
const MAX_EXCERPT_CHARS = 380
const MAX_READ_SPAN = 3
const MAX_PAGE_CHARS = 3200

function tokenize (text) {
  const norm = String(text || '').normalize('NFKC').toLowerCase()
  const out = []
  const latin = norm.match(/[a-z0-9]{2,}/g)
  if (latin) out.push(...latin)
  const cjkRuns = norm.match(/[\u3400-\u9fff]+/g)
  if (cjkRuns) {
    for (const run of cjkRuns) {
      if (run.length === 1) {
        out.push(run)
      } else {
        for (let i = 0; i < run.length - 1; i++) out.push(run.slice(i, i + 2))
        if (run.length <= 4) out.push(run)
      }
    }
  }
  return out
}

function buildExcerpt (text, queryTokens, rawQuery) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim()
  if (clean.length <= MAX_EXCERPT_CHARS) return clean
  const lower = clean.normalize('NFKC').toLowerCase()
  const qNorm = String(rawQuery || '').normalize('NFKC').toLowerCase().trim()
  let hit = qNorm.length >= 2 ? lower.indexOf(qNorm) : -1
  if (hit < 0) {
    for (const tok of queryTokens) {
      const idx = lower.indexOf(tok)
      if (idx >= 0) {
        hit = idx
        break
      }
    }
  }
  if (hit < 0) return `${clean.slice(0, MAX_EXCERPT_CHARS)}…`
  const start = Math.max(0, hit - 100)
  const end = Math.min(clean.length, start + MAX_EXCERPT_CHARS)
  return `${start > 0 ? '…' : ''}${clean.slice(start, end)}${end < clean.length ? '…' : ''}`
}

/**
 * Creates pure, whitelisted study tool executors.
 * @param {{ docs?: Array<{ docKey: string; fileId: string; name: string; pageCount: number }>; notes?: Array<{ id: string; title: string; body: string }> }} scope
 * @param {(fileId: string) => string[] | null} loadText
 */
function createStudyTools (scope, loadText) {
  const docs = Array.isArray(scope?.docs) ? scope.docs : []
  const notes = Array.isArray(scope?.notes) ? scope.notes : []
  const docByKey = new Map(docs.map((d) => [String(d.docKey).toUpperCase(), d]))
  const pageCache = new Map()

  function getPages (fileId) {
    if (pageCache.has(fileId)) return pageCache.get(fileId)
    const loaded = typeof loadText === 'function' ? loadText(fileId) : null
    const pages = Array.isArray(loaded) ? loaded : []
    pageCache.set(fileId, pages)
    return pages
  }

  function searchCourseMaterials ({ query, docKey, limit } = {}) {
    const q = String(query || '').trim()
    if (!q) {
      return { ok: false, error: '请提供检索关键词（query）', matches: [] }
    }
    const maxItems = Math.max(1, Math.min(MAX_SEARCH_RESULTS, Number(limit) || 5))
    const qTokens = Array.from(new Set(tokenize(q)))
    if (qTokens.length === 0) {
      return { ok: true, query: q, matches: [], note: '未提取到有效检索词' }
    }

    let targetDocs = docs
    let includeNotes = true
    if (docKey) {
      const normalizedKey = String(docKey).trim().toUpperCase()
      const found = docByKey.get(normalizedKey)
      if (!found) {
        return {
          ok: false,
          error: `未找到编号为 ${docKey} 的授权资料。可用编号：${docs.map((d) => `${d.docKey}(${d.name})`).join('、') || '无'}`,
          matches: []
        }
      }
      targetDocs = [found]
      includeNotes = false
    }

    const qNorm = q.normalize('NFKC').toLowerCase()
    const hits = []

    for (const doc of targetDocs) {
      const pages = getPages(doc.fileId)
      for (let i = 0; i < pages.length; i++) {
        const text = String(pages[i] || '')
        if (!text.trim()) continue
        const norm = text.normalize('NFKC').toLowerCase()
        let score = 0
        if (qNorm.length >= 2 && norm.includes(qNorm)) score += 6
        for (const tok of qTokens) {
          if (norm.includes(tok)) score += tok.length >= 3 ? 2 : 1
        }
        if (score > 0) {
          hits.push({
            kind: 'document',
            docKey: doc.docKey,
            fileName: doc.name,
            page: i + 1,
            score,
            excerpt: buildExcerpt(text, qTokens, q)
          })
        }
      }
    }

    if (includeNotes) {
      for (const note of notes) {
        const text = `${note.title || ''}\n${note.body || ''}`
        if (!text.trim()) continue
        const norm = text.normalize('NFKC').toLowerCase()
        let score = 0
        if (qNorm.length >= 2 && norm.includes(qNorm)) score += 6
        for (const tok of qTokens) {
          if (norm.includes(tok)) score += tok.length >= 3 ? 2 : 1
        }
        if (score > 0) {
          hits.push({
            kind: 'note',
            title: note.title || '未命名笔记',
            score,
            excerpt: buildExcerpt(note.body || '', qTokens, q)
          })
        }
      }
    }

    hits.sort((a, b) => b.score - a.score || (a.page || 0) - (b.page || 0))
    return {
      ok: true,
      query: q,
      totalMatches: hits.length,
      matches: hits.slice(0, maxItems).map(({ score: _score, ...rest }) => rest)
    }
  }

  function readDocumentPage ({ docKey, page, span } = {}) {
    const normalizedKey = docKey
      ? String(docKey).trim().toUpperCase()
      : (docs[0]?.docKey ? String(docs[0].docKey).toUpperCase() : '')
    const doc = docByKey.get(normalizedKey)
    if (!doc) {
      return {
        ok: false,
        error: `未找到编号为 ${docKey || '(空)'} 的授权资料。可用编号：${docs.map((d) => `${d.docKey}(${d.name})`).join('、') || '无'}`
      }
    }
    const pages = getPages(doc.fileId)
    if (pages.length === 0) {
      return { ok: false, error: `资料 ${doc.docKey}《${doc.name}》尚无提取文本` }
    }
    const startPage = Math.max(1, Math.min(pages.length, Math.round(Number(page) || 1)))
    const count = Math.max(1, Math.min(MAX_READ_SPAN, Math.round(Number(span) || 1)))
    const endPage = Math.min(pages.length, startPage + count - 1)
    const slice = []
    for (let p = startPage; p <= endPage; p++) {
      const raw = String(pages[p - 1] || '').trim()
      const truncated = raw.length > MAX_PAGE_CHARS ? `${raw.slice(0, MAX_PAGE_CHARS)}…（本页过长已截断）` : raw
      slice.push({ page: p, text: truncated })
    }
    return {
      ok: true,
      docKey: doc.docKey,
      fileName: doc.name,
      startPage,
      endPage,
      totalPages: pages.length,
      pages: slice
    }
  }

  return { searchCourseMaterials, readDocumentPage }
}

module.exports = { createStudyTools }
