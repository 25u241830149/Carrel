import { useEffect, type RefObject } from 'react'

// Only the main process resolves document-relative paths. Revoke every Blob
// when the document, view or thumbnail changes, including during pending reads.
export function useMarkdownImages (
  contentRef: RefObject<HTMLElement | null>,
  path: string,
  html: string | null,
  limit?: number
) {
  useEffect(() => {
    if (!html) return
    const root = contentRef.current
    if (!root) return
    const imgs = root.querySelectorAll<HTMLImageElement>('img[data-local-src]')
    if (!imgs.length) return

    let cancelled = false
    const urls: string[] = []

    void (async () => {
      for (const [index, img] of imgs.entries()) {
        if (cancelled) return
        // Thumbnails are clipped and never scroll. Skip offscreen assets.
        if (limit !== undefined && (index >= limit || img.getBoundingClientRect().top >= root.getBoundingClientRect().bottom)) break
        const rel = img.getAttribute('data-local-src')
        if (!rel) continue
        const showAlt = () => {
          if (cancelled) return
          const caption = document.createElement('span')
          caption.className = 'md-image-fallback'
          caption.textContent = img.alt || '图片不可用'
          img.replaceWith(caption)
        }
        try {
          const asset = await window.cs.readDocAsset(path, rel)
          if (cancelled) return
          if (!asset) {
            showAlt()
            continue
          }
          const buffer = asset.bytes.buffer.slice(
            asset.bytes.byteOffset,
            asset.bytes.byteOffset + asset.bytes.byteLength
          ) as ArrayBuffer
          const blobUrl = URL.createObjectURL(new Blob([buffer], { type: asset.mime }))
          urls.push(blobUrl)
          img.onerror = showAlt
          img.src = blobUrl
          if (limit !== undefined) await img.decode()
        } catch {
          showAlt()
        }
      }
    })()

    return () => {
      cancelled = true
      for (const url of urls) URL.revokeObjectURL(url)
    }
  }, [path, html, contentRef, limit])
}
