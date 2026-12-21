import type { FileRec } from '../types'
import type { ReadingState } from '../shared/contracts/reader'
import { isPagedFile } from '../lib/office.ts'
import { clampPage, clampScrollRatio } from './readingState.ts'

/** null means no scrolling is possible along this axis. */
export function flowRatio (scrollTop: number, range: number): number | null {
  if (range <= 0) return null
  // scrollTop may be fractional even though scrollHeight and clientHeight are integers.
  if (scrollTop > 0 && range - scrollTop < 1) return 1
  return clampScrollRatio(scrollTop / range) ?? 0
}

type Viewport = Pick<HTMLElement, 'scrollTop' | 'scrollLeft' | 'scrollHeight' | 'scrollWidth' | 'clientHeight' | 'clientWidth'>
export type ScrollPosition = Pick<ReadingState['location'], 'scrollRatio' | 'scrollLeftRatio' | 'fitsViewport'>

export function sameScrollPosition (saved: ScrollPosition | undefined, next: ScrollPosition): boolean {
  if (!saved || saved.fitsViewport !== next.fitsViewport) return false
  return Boolean(next.fitsViewport) || (saved.scrollRatio === next.scrollRatio && saved.scrollLeftRatio === next.scrollLeftRatio)
}

export function scrollPosition (view: Viewport): ScrollPosition {
  const vertical = flowRatio(view.scrollTop, view.scrollHeight - view.clientHeight)
  const horizontal = flowRatio(view.scrollLeft, view.scrollWidth - view.clientWidth)
  // Keep the last scroll offsets when the whole document temporarily fits.
  if (vertical === null && horizontal === null) return { fitsViewport: true }
  return { fitsViewport: false, scrollRatio: vertical ?? undefined, scrollLeftRatio: horizontal ?? undefined }
}

function percentage (ratio: number) {
  return ratio === 1 ? 100 : Math.min(99, Math.round(ratio * 100))
}

/** A full bar can mean "fits on screen", which is distinct from reaching the end. */
export function readingProgress (file: FileRec, page: number | undefined, saved?: ReadingState) {
  const image = file.kind === 'image'
  const markdown = file.kind === 'md'
  const ext = file.ext.replace(/^\./, '').toUpperCase()
  const format = markdown && ext !== 'TXT' ? 'Markdown' : ext
  const paged = isPagedFile(file) && file.pageCount > 0
  if (!paged && !markdown && !image) return { label: format, percent: null, text: '' }

  const current = clampPage(page ?? saved?.location.page ?? 1, file.pageCount)
  const location = saved?.location?.kind === (paged ? 'page' : 'flow') ? saved.location : undefined
  const fits = !file.missing && (!paged || file.pageCount === 1) && location?.fitsViewport
  const position = paged ? `第 ${current} / ${file.pageCount} 页`
    : image ? '单张图片' : fits ? '单页文档' : '连续阅读'
  const label = `${format} · ${position}`
  if (fits) return { label, percent: 100, text: image ? '完整可见' : '全文可见' }

  // Prefer vertical progress, but a wide image or PDF may only pan sideways.
  const ratio = paged && file.pageCount > 1 ? current / file.pageCount
    : clampScrollRatio(location?.scrollRatio) ?? clampScrollRatio(location?.scrollLeftRatio) ?? 0
  const percent = percentage(ratio)
  return { label, percent, text: `${percent}%` }
}
