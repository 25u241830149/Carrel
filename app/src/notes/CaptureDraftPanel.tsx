// AI answer draft: the user edits the excerpt before anything reaches a note.
// Cancelling writes nothing; confirming inserts body and selected sources together.

import { useState } from 'react'
import { useStore } from '../store'
import { Select } from '../components/Select'
import { buildAnswerCaptureMarkdown, capturePlacement } from './capture'
import { useNoteUi } from './ui'
import './notes.css'
import { useModalA11y } from '../lib/useModalA11y'

export function CaptureDraftPanel () {
  const draft = useNoteUi((s) => s.draft)
  const updateDraft = useNoteUi((s) => s.updateDraft)
  const closeDraft = useNoteUi((s) => s.closeDraft)
  const notes = useStore((s) => s.notes)
  const resources = useStore((s) => s.resources)
  const positions = useStore((s) => s.notePositions)
  const blocks = useStore((s) => s.noteBlocks)
  const insertCapture = useStore((s) => s.insertCapture)
  const notify = useStore((s) => s.notify)
  const flashInsert = useNoteUi((s) => s.flashInsert)
  const setFeedback = useNoteUi((s) => s.setFeedback)

  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useModalA11y(Boolean(draft), () => { if (!busy) closeDraft() })

  if (!draft) return null

  const content = draft.content.trim()
  const resourceTitles: Record<string, string | undefined> = {}
  for (const [id, resource] of Object.entries(resources)) resourceTitles[id] = resource.title
  const markdown = buildAnswerCaptureMarkdown({
    content,
    candidates: draft.sourceCandidates,
    resourceTitles,
    docKeyToResourceId: draft.docKeyToResourceId
  })
  const target = notes.find((note) => note.id === draft.targetNoteId)
  const placementAtPosition = capturePlacement(positions[draft.targetNoteId], blocks[draft.targetNoteId] ?? [])

  const insertDraft = async () => {
    if (busy || !target) return
    if (!content) {
      setError('草稿为空，先写一点内容')
      return
    }
    setBusy(true)
    setError('')
    try {
      const result = await insertCapture({
        targetNoteId: draft.targetNoteId,
        placement: draft.placement,
        contentMarkdown: markdown,
        sourceCandidates: draft.sourceCandidates,
        operationId: draft.id
      })
      flashInsert(draft.targetNoteId, result.insertedBlockId, result.insertedRange.from, result.insertedRange.to)
      setFeedback({
        noteId: draft.targetNoteId,
        blockId: result.insertedBlockId,
        operationId: draft.id,
        label: `已加入《${target?.title || '笔记'}》`,
        at: Date.now()
      })
      closeDraft()
      notify('已插入整理后的内容')
    } catch (err) {
      setError((err as Error).message || '插入失败')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="note-draft-backdrop" onMouseDown={(event) => { if (!busy && event.currentTarget === event.target) closeDraft() }}>
      <section className="note-draft" role="dialog" aria-modal="true" aria-label="整理 AI 回答到笔记">
        <div className="note-draft-head">
          <h2>整理到笔记</h2>
        </div>

        <div className="note-draft-body">
          <textarea
            disabled={busy}
            value={draft.content}
            aria-label="整理草稿"
            placeholder="删减、改写或补充自己的理解"
            onChange={(event) => updateDraft({ content: event.target.value })}
          />

          <div className="note-draft-row">
            <label htmlFor="draft-target">目标笔记</label>
            <Select
              id="draft-target"
              disabled={busy || !notes.length}
              value={draft.targetNoteId}
              onChange={(event) => {
                const targetNoteId = event.target.value
                updateDraft({
                  targetNoteId,
                  placement: capturePlacement(positions[targetNoteId], blocks[targetNoteId] ?? [])
                })
              }}
            >
              {!notes.length && <option value="">暂无笔记</option>}
              {notes.map((note) => (
                <option key={note.id} value={note.id}>
                  {note.title || '未命名笔记'}
                </option>
              ))}
            </Select>

            <label htmlFor="draft-placement">落点</label>
            <Select
              id="draft-placement"
              disabled={busy || !target}
              value={draft.placement.kind === 'append' ? 'append' : 'position'}
              onChange={(event) => updateDraft({
                placement: event.target.value === 'append' ? { kind: 'append' } : placementAtPosition
              })}
            >
              <option value="position">当前写作位置之后</option>
              <option value="append">文末</option>
            </Select>
          </div>

          {!target && <p className="hint" role="status">请先新建或选择一篇笔记。</p>}
          <div className="note-draft-sources">
            <p>{draft.sourceCandidates.length ? '来源 · 取消勾选后将不附带对应链接' : '没有可附加的来源，将只插入正文。'}</p>
            {draft.sourceCandidates.length === 0 ? null : (
              draft.sourceCandidates.map((candidate, index) => {
                const resource = resources[candidate.resourceId]
                const label = candidate.selector.type === 'document-text'
                  ? `${resource?.title ?? '资料'} · 第 ${candidate.selector.page} 页${candidate.selector.quote.exact ? `（${candidate.selector.quote.exact.slice(0, 18)}${candidate.selector.quote.exact.length > 18 ? '…' : ''}）` : ''}`
                  : candidate.selector.type === 'message'
                    ? `${resource?.title ?? 'AI 学习助手'} · 回答原文`
                    : resource?.title ?? '来源'
                return (
                  <label key={`${candidate.resourceId}-${index}`} className="note-draft-source">
                    <input
                      type="checkbox"
                      disabled={busy}
                      checked={candidate.selected}
                      onChange={(event) => {
                        const sourceCandidates = draft.sourceCandidates.map((item, itemIndex) =>
                          itemIndex === index ? { ...item, selected: event.target.checked } : item
                        )
                        updateDraft({ sourceCandidates })
                      }}
                    />
                    <span>{label}</span>
                    <span className="hint">{candidate.relation === 'quotes' ? '引用' : '整理自'}</span>
                  </label>
                )
              })
            )}
          </div>

          {error ? <p className="msg-error" role="alert">{error}</p> : null}
        </div>

        <div className="note-draft-foot">
          <button type="button" className="btn" disabled={busy} onClick={closeDraft}>
            取消
          </button>
          <button type="button" className="btn btn-primary" aria-busy={busy} disabled={busy || !target} onClick={() => void insertDraft()}>
            {busy ? '插入中…' : '确认插入'}
          </button>
        </div>
      </section>
    </div>
  )
}
