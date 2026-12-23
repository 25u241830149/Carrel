import { useEffect, useRef, useState, type ReactNode } from 'react'
import 'katex/dist/katex.min.css'
import 'highlight.js/styles/github.css'
import { renderMarkdownOpening } from '../../lib/markdownDoc'
import { textCache } from '../../store'
import type { FileRec } from '../../types'
import { useMarkdownImages } from './useMarkdownImages'

export default function MarkdownThumbnail ({ file, fallback }: { file: FileRec; fallback: ReactNode }) {
  const root = useRef<HTMLDivElement>(null)
  const [html, setHtml] = useState('')

  useEffect(() => {
    let cancelled = false
    async function load () {
      try {
        const raw = textCache.get(file.id)?.[0] ?? await window.cs.readText(file.path)
        if (!cancelled) setHtml(renderMarkdownOpening(raw))
      } catch {
        if (!cancelled) setHtml('')
      }
    }
    void load()
    return () => { cancelled = true }
  }, [file.id, file.path, file.hash])

  useMarkdownImages(root, file.path, html, 2)
  if (!html) return fallback

  return (
    <div
      ref={root}
      className="file-preview-text md-page"
      inert
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  )
}
