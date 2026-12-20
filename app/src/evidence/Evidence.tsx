import { useState } from 'react'
import type { ChatMessage, Rect } from '../types'
import { useStore } from '../store'
import './evidence.css'

export function Evidence ({ message: m }: { message: ChatMessage }) {
  const [open, setOpen] = useState(false)
  const r = m.contextReceipt
  const source = m.evidence
  const jump = async (fileId: string | undefined, page: number, quote = '', rects?: Rect[]) => {
    const s = useStore.getState()
    const file = s.files.find(f => f.id === fileId)
    if (!file || file.missing) return s.notify('原资料不可用，已保留提问时的摘录。', 'error')
    if (page > file.pageCount && file.pageCount) return s.notify('原页已不存在。', 'error')
    await s.openFile(file.id)
    if (useStore.getState().workspace.activeTab !== file.id) return
    s.setReaderPanel('doc')
    s.setPage(file.id, page)
    if (file.id === m.fileId && source?.hash && file.hash !== source.hash) {
      s.notify('资料版本已变，原始位置可能有偏差。')
      rects = undefined
    }
    s.focusOn(file.id, page, quote, rects)
  }
  if (!r && !m.citations?.length && !m.fileId) return null
  const name = m.docRegistry?.find(d=>d.fileId === m.fileId)?.fileName ?? '原资料'
  return <section className="answer-evidence">
    <button className="link evidence-toggle" type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
      {open ? '收起引用详情' : '查看引用详情'} <span aria-hidden="true">{open ? '⌃' : '⌄'}</span>
    </button>
    {open && <div className="evidence-body">
      {m.fileId && <button className="evidence-jump" type="button" data-file-id={m.fileId} data-page={m.page ?? 1}
        onClick={() => void jump(m.fileId, m.page ?? 1, source?.region ? '' : source?.text, source?.rects)}>
        <strong>{source?.region ? (m.withImage ? '框选截图' : '框内文字行') : source?.text ? '提问选区' : '提问位置'} · {name} · 第 {m.page ?? 1} 页 ↗</strong>
        {source?.text && <span>{source.text}</span>}
        {source?.truncated && <small>选区过长，此处仅显示送入上下文的片段。</small>}
      </button>}
      {r && <>
        <div className="evidence-stat">本轮上下文 · {r.mode === 'retrieved' ? '检索选取' : r.mode === 'full' ? '整份资料' : '当前页'} · {r.pagesIncluded} 页
          {m.withImage && !source?.region ? ' · 本页截图' : ''} · {r.historyMessages} 条历史消息</div>
        {source?.pages?.map(d => <div key={d.fileId} className="evidence-pages">
          <span>{d.name}</span>
          {d.pages.map(page => <button type="button" className="link" key={page} data-file-id={d.fileId} data-page={page}
            onClick={() => void jump(d.fileId, page)}>第 {page} 页</button>)}
        </div>)}
        {r.mode === 'full' && m.docRegistry?.map(d => <div key={d.fileId}>{d.fileName}</div>)}
        {source?.notes?.length ? <div>附带笔记 · {source.notes.join('、')}</div> : null}
        {source?.annotations && <details><summary>随附批注</summary><div>{source.annotations}</div></details>}
      </>}
      <div className="evidence-stat">回答引用 · 原文匹配 {m.citations?.length || 0} 处</div>
      {m.citations?.map((c,i) => <button type="button" key={i} className="evidence-jump" data-file-id={c.fileId ?? m.fileId}
        data-page={c.page} data-quote={c.quote} onClick={() => void jump(c.fileId ?? m.fileId, c.page, c.quote)}>
        <strong>{m.docRegistry?.find(d=>d.fileId === c.fileId)?.fileName ?? name} · 第 {c.page} 页 ↗</strong>
        <span>{c.quote}</span>
      </button>)}
      <small>原文匹配仅核对摘录，结论仍需自行判断。{m.providerName === '演示模式' ? '本地演示未外发资料。' : ''}</small>
    </div>}
  </section>
}
