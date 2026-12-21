import type { FileRec } from '../types'
import type { ReadingState } from '../shared/contracts/reader'
import { isPagedFile } from '../lib/office.ts'
import { clampPage, clampScrollRatio } from './readingState.ts'

/** null means the whole document fits. Never infer completion just from opening it. */
export function flowRatio (scrollTop: number, range: number): number | null {
  if (range <= 0) return null
  // scrollTop may be fractional even though scrollHeight and clientHeight are integers.
  if (scrollTop > 0 && range - scrollTop < 1) return 1
  return clampScrollRatio(scrollTop / range) ?? 0
}

/** The bar shows the current position, not the furthest position ever visited. */
export function readingProgress (file: FileRec, page: number | undefined, saved?: ReadingState) {
  if (file.kind === 'md') {
    const location = saved?.location
    const label = file.ext.toLowerCase().replace(/^\./, '') === 'txt' ? 'TXT' : 'Markdown'
    if (location?.kind === 'flow' && location.fitsViewport) {
      return { label: label + ' · 全文一屏', percent: null }
    }
    const ratio = location?.kind === 'flow' ? clampScrollRatio(location.scrollRatio) ?? 0 : 0
    return { label, percent: ratio === 1 ? 100 : Math.min(99, Math.round(ratio * 100)) }
  }
  if (isPagedFile(file) && file.pageCount > 1) {
    const total = file.pageCount
    const current = clampPage(page ?? saved?.location.page ?? 1, total)
    return {
      label: `第 ${current} 页 / 共 ${total} 页`,
      percent: current === total ? 100 : Math.min(99, Math.round(current / total * 100))
    }
  }
  return { label: file.ext.replace(/^\./, '').toUpperCase(), percent: null }
}
