import { Popover } from '../../components/Popover'
import { openNoteAt } from '../../notes/openNote'
import type { ReaderBacklink } from '../backlinks'
import '../backlinks.css'

export function BacklinkRows ({ rows, onOpen }: { rows: ReaderBacklink[]; onOpen?: () => void }) {
  if (!rows.length) return null
  return (
    <div className="reader-backlinks">
      {rows.map(row => (
        <button type="button" key={row.noteId + ':' + row.linkId} data-note-id={row.noteId}
          data-link-id={row.linkId} onClick={() => { openNoteAt(row.noteId, row.blockId); onOpen?.() }}>
          <strong>↗ {row.title}</strong>
          {row.page && <small>第 {row.page} 页</small>}
          {(row.quote || row.excerpt) && <span>{row.quote || row.excerpt}</span>}
        </button>
      ))}
    </div>
  )
}

export function DocumentBacklinks ({ rows, page }: { rows: ReaderBacklink[]; page: number }) {
  const here = rows.filter(row => row.page === page)
  const others = rows.filter(row => row.page !== page)
  return (
    <Popover width={318} align="right" dismissOnClick trigger={() => (
      <span className="link reader-related-trigger">
        关联笔记 {new Set(rows.map(row => row.noteId)).size}
      </span>
    )}>
      <div className="reader-links-menu">
        {!rows.length && <p>选中原文或打开批注，加入笔记并保留来源后，可在这里返回对应段落。</p>}
        {here.length > 0 && <h4>本页 · {here.length} 处</h4>}
        <BacklinkRows rows={here} />
        {others.length > 0 && <h4>这份资料的其他引用</h4>}
        <BacklinkRows rows={others} />
      </div>
    </Popover>
  )
}
