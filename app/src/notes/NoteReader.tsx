import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react'
import { renderNoteMarkdown } from '../lib/markdownDoc'
import { resolveNoteImageUrl } from './noteImageCache'
import { sourceStatus, type SourceStatusInput } from './sourceStatus'
import './noteReader.css'

export interface NoteReaderHandle {
  reveal: (offset: number) => void
}

interface NoteReaderProps {
  body: string
  statusInput: SourceStatusInput
  onOpenRef: (refId: string) => void
  onEdit: () => void
}

export const NoteReader = forwardRef<NoteReaderHandle, NoteReaderProps>(function NoteReader (
  { body, statusInput, onOpenRef, onEdit }, ref
) {
  const root = useRef<HTMLElement>(null)
  const { blocks, headings } = useMemo(() => renderNoteMarkdown(body), [body])

  useEffect(() => {
    let active = true
    for (const image of root.current?.querySelectorAll<HTMLImageElement>('img[data-local-src]') ?? []) {
      void resolveNoteImageUrl(image.dataset.localSrc!).then(url => {
        if (!active) return
        if (url) image.src = url
        else image.replaceWith(document.createTextNode(image.alt + '（图片缺失）'))
      })
    }
    return () => { active = false }
  }, [blocks])

  useEffect(() => {
    for (const link of root.current?.querySelectorAll<HTMLAnchorElement>('a[data-ref]') ?? []) {
      const view = sourceStatus(link.dataset.ref!, statusInput)
      link.title = view.title
      link.dataset.status = view.status
    }
  }, [blocks, statusInput])

  useImperativeHandle(ref, () => ({
    reveal (offset) {
      const index = blocks.findIndex(block => block.to > offset)
      const hit = root.current?.children[index < 0 ? blocks.length - 1 : index]
      if (!hit) return
      hit.scrollIntoView({ block: 'center' })
      hit.classList.add('wysiwyg-block-flash')
      setTimeout(() => hit.classList.remove('wysiwyg-block-flash'), 1600)
    }
  }), [blocks])

  const jump = (id: string) => {
    if (id) root.current?.querySelector('#' + CSS.escape(id))?.scrollIntoView({ block: 'start' })
  }

  return (
    <>
      {headings.length > 1 && (
        <div className="note-reader-tools">
          <select aria-label="跳转到笔记标题" value="" onChange={event => jump(event.currentTarget.value)}>
            <option value="">目录 · {headings.length} 节</option>
            {headings.map(h => <option key={h.id} value={h.id}>{'　'.repeat(h.level - 1)}{h.text}</option>)}
          </select>
        </div>
      )}
      <article
        className="note-preview note-reader"
        aria-label="Markdown 阅读"
        tabIndex={0}
        ref={root}
        onClick={event => {
          const link = (event.target as Element).closest('a')
          if (!link) return
          const href = link.getAttribute('href') ?? ''
          if (/^https?:/i.test(href)) return
          event.preventDefault()
          if (link.dataset.ref) onOpenRef(link.dataset.ref)
          else if (href.startsWith('#')) {
            try { jump('note-md-h-' + decodeURIComponent(href.slice(1))) } catch { /* invalid local fragment */ }
          }
        }}
      >
        {blocks.map(block => (
          <div className="note-reading-block" key={block.from} data-offset={block.from} dangerouslySetInnerHTML={{ __html: block.html }} />
        ))}
        {!blocks.length && <button type="button" className="btn btn-ghost" onClick={onEdit}>笔记还是空的，开始写作</button>}
      </article>
    </>
  )
})
