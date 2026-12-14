// Local note image cache & upload helper.
// Persists pasted/dropped/picked images into Electron userData/note-assets/
// and stores clean `note-asset:<id>` references in Markdown.

const NOTE_ASSET_PREFIX = 'note-asset:'
const objectUrlCache = new Map<string, string>()
const inflight = new Map<string, Promise<string | null>>()

export function isNoteAssetUrl (src: string): boolean {
  return src.startsWith(NOTE_ASSET_PREFIX)
}

export function noteAssetIdOf (src: string): string {
  return src.slice(NOTE_ASSET_PREFIX.length)
}

export async function resolveNoteImageUrl (src: string): Promise<string | null> {
  if (!src) return null
  if (!isNoteAssetUrl(src)) return src
  const assetId = noteAssetIdOf(src)
  const hit = objectUrlCache.get(assetId)
  if (hit) return hit
  const pending = inflight.get(assetId)
  if (pending) return pending

  const promise = (async () => {
    try {
      const read = window.cs?.readNoteImage
      if (!read) return null
      const res = await read(assetId)
      if (!res?.bytes) return null
      const raw = res.bytes instanceof Uint8Array ? res.bytes : new Uint8Array(res.bytes)
      const copy = new Uint8Array(raw.byteLength)
      copy.set(raw)
      const blob = new Blob([copy], { type: res.mime || 'image/png' })
      const url = URL.createObjectURL(blob)
      objectUrlCache.set(assetId, url)
      return url
    } catch {
      return null
    } finally {
      inflight.delete(assetId)
    }
  })()

  inflight.set(assetId, promise)
  return promise
}

export async function saveBlobToNoteAsset (file: Blob): Promise<{ assetId: string; url: string } | null> {
  const mime = file.type || 'image/png'
  if (!/^image\/(png|jpeg|jpg|webp|gif)$/i.test(mime)) return null
  const buf = new Uint8Array(await file.arrayBuffer())
  if (!window.cs?.saveNoteImage) {
    // Fallback for non-Electron preview environments
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result || ''))
      reader.onerror = () => reject(reader.error)
      reader.readAsDataURL(file)
    })
    return { assetId: 'inline', url: dataUrl }
  }
  const saved = await window.cs.saveNoteImage(buf, mime)
  const blobUrl = URL.createObjectURL(file)
  objectUrlCache.set(saved.assetId, blobUrl)
  return saved
}
