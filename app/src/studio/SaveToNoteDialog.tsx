import { useEffect, useMemo, useState } from 'react'
import { ActionDialog } from '../components/ActionDialog'
import { Select } from '../components/Select'
import { IconSource } from '../components/Icons'
import type { Note } from '../types'
import {
  buildQuestionNoteMarkdown,
  hasQuestionUserAnswer,
  pickDefaultTargetNoteId
} from './engine'
import type { QuizChatMessage, QuizQuestion, StudySourceRef } from './types'

const NEW_NOTE_VALUE = '__new__'

export interface SaveToNotePayload {
  targetNoteId: string | null
  newNoteTitle: string
  content: string
  source?: StudySourceRef
}

export function SaveToNoteDialog ({
  courseId,
  notes,
  mode,
  question,
  chat = [],
  initialMarkdown = '',
  defaultTitle,
  source,
  onClose,
  onConfirm
}: {
  courseId: string | null
  notes: Note[]
  mode: 'quiz' | 'mindmap'
  question?: QuizQuestion
  chat?: QuizChatMessage[]
  initialMarkdown?: string
  defaultTitle: string
  source?: StudySourceRef
  onClose: () => void
  onConfirm: (payload: SaveToNotePayload) => Promise<void> | void
}) {
  const { sameCourseNotes, otherNotes } = useMemo(() => {
    const sorted = [...notes].sort((a, b) => b.updatedAt - a.updatedAt)
    return {
      sameCourseNotes: sorted.filter((note) => (note.courseId ?? null) === courseId),
      otherNotes: sorted.filter((note) => (note.courseId ?? null) !== courseId)
    }
  }, [notes, courseId])

  const defaultTarget = useMemo(() => {
    const match = pickDefaultTargetNoteId(notes, courseId)
    return match ?? NEW_NOTE_VALUE
  }, [notes, courseId])

  const [target, setTarget] = useState(defaultTarget)
  const [newTitle, setNewTitle] = useState(defaultTitle)
  const [includePrompt, setIncludePrompt] = useState(true)
  const [includeAnswer, setIncludeAnswer] = useState(Boolean(question && hasQuestionUserAnswer(question)))
  const [includeExplanation, setIncludeExplanation] = useState(true)
  const [includeChat, setIncludeChat] = useState(chat.length > 0)

  const assembled = useMemo(() => {
    if (mode === 'quiz' && question) {
      return buildQuestionNoteMarkdown(question, {
        includePrompt,
        includeAnswer,
        includeExplanation,
        includeChat,
        chat
      })
    }
    return initialMarkdown
  }, [mode, question, includePrompt, includeAnswer, includeExplanation, includeChat, chat, initialMarkdown])

  const [content, setContent] = useState(assembled)

  useEffect(() => {
    setContent(assembled)
  }, [assembled])

  const creating = target === NEW_NOTE_VALUE
  const canConfirm = content.trim().length > 0 && (!creating || newTitle.trim().length > 0)
  const canIncludeAnswer = Boolean(question && hasQuestionUserAnswer(question))
  const canIncludeChat = chat.length > 0

  return (
    <ActionDialog
      title="沉淀到笔记"
      action={creating ? '新建并写入' : '写入笔记'}
      disabled={!canConfirm}
      onClose={onClose}
      onConfirm={() => {
        void onConfirm({
          targetNoteId: creating ? null : target,
          newNoteTitle: newTitle.trim() || defaultTitle,
          content: content.trim(),
          source
        })
      }}
    >
      <div className="save-note-dialog">
        <label className="field">
          <span>目标笔记</span>
          <Select value={target} onChange={(e) => setTarget(e.target.value)} aria-label="目标笔记">
            <option value={NEW_NOTE_VALUE}>新建笔记</option>
            {sameCourseNotes.length > 0 ? (
              <optgroup label="当前课程">
                {sameCourseNotes.map((note) => (
                  <option key={note.id} value={note.id}>{note.title || '未命名笔记'}</option>
                ))}
              </optgroup>
            ) : null}
            {otherNotes.length > 0 ? (
              <optgroup label="其他课程">
                {otherNotes.map((note) => (
                  <option key={note.id} value={note.id}>{note.title || '未命名笔记'}</option>
                ))}
              </optgroup>
            ) : null}
          </Select>
        </label>

        {creating ? (
          <label className="field">
            <span>笔记标题</span>
            <input
              data-dialog-input
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder={defaultTitle}
            />
          </label>
        ) : null}

        {mode === 'quiz' ? (
          <div className="save-note-checks" role="group" aria-label="包含内容">
            <label className="save-note-check">
              <input type="checkbox" checked={includePrompt} onChange={(e) => setIncludePrompt(e.target.checked)} />
              <span>题目</span>
            </label>
            {canIncludeAnswer ? (
              <label className="save-note-check">
                <input type="checkbox" checked={includeAnswer} onChange={(e) => setIncludeAnswer(e.target.checked)} />
                <span>我的作答</span>
              </label>
            ) : null}
            <label className="save-note-check">
              <input type="checkbox" checked={includeExplanation} onChange={(e) => setIncludeExplanation(e.target.checked)} />
              <span>参考解析</span>
            </label>
            {canIncludeChat ? (
              <label className="save-note-check">
                <input type="checkbox" checked={includeChat} onChange={(e) => setIncludeChat(e.target.checked)} />
                <span>AI 追问（{chat.length}）</span>
              </label>
            ) : null}
          </div>
        ) : null}

        <label className="field">
          <span>内容预览</span>
          <textarea
            className="save-note-preview"
            rows={8}
            value={content}
            onChange={(e) => setContent(e.target.value)}
          />
        </label>

        {source ? (
          <div className="save-note-source">
            <IconSource size={12} />
            <span>附带来源：{source.title}{source.page ? ` · 第 ${source.page} 页` : ''}</span>
          </div>
        ) : null}
      </div>
    </ActionDialog>
  )
}
