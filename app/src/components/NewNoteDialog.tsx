import { useState } from 'react'
import { useNoteUi, type NewNoteRequest } from '../notes/ui'
import { useStore } from '../store'
import { ActionDialog } from './ActionDialog'
import { CourseOptions } from './CourseFilter'
import { Select } from './Select'

export function NewNoteDialog () {
  const request = useNoteUi(s => s.newNote)
  return request && <NewNoteForm request={request} />
}

function NewNoteForm ({ request }: { request: NewNoteRequest }) {
  const courses = useStore(s => s.courses)
  const [title, setTitle] = useState(request.title ?? '')
  const [courseId, setCourseId] = useState(() =>
    courses.find(course => course.id === request.courseId)?.id ?? null
  )
  const close = () => useNoteUi.setState({ newNote: null })
  const valid = Boolean(title.trim()) && (!courseId || courses.some(course => course.id === courseId))

  const create = () => {
    if (!valid || useNoteUi.getState().newNote !== request) return
    const state = useStore.getState()
    const id = state.createNote(title.trim(), courseId, request.origin)
    close()
    request.onCreated?.(id, courseId)
    if (state.view !== 'workspace' && state.view !== 'notes') state.setView('notes')
    if (request.focusEditor !== false) useNoteUi.getState().requestFocus(id, 'end')
  }

  return (
    <ActionDialog title="新建笔记" action="创建" disabled={!valid} onClose={close} onConfirm={create}>
      <NewNoteFields title={title} courseId={courseId} onTitle={setTitle} onCourse={setCourseId} />
    </ActionDialog>
  )
}

export function NewNoteFields ({ title, courseId, onTitle, onCourse }: {
  title: string
  courseId: string | null
  onTitle: (title: string) => void
  onCourse: (courseId: string | null) => void
}) {
  return (
    <>
      <label className="field">
        <span>笔记标题</span>
        <input data-dialog-input value={title} onChange={event => onTitle(event.target.value)}
          placeholder="如 第三章复习要点" required />
      </label>
      <label className="field">
        <span>所属课程</span>
        <Select className="note-course-select" aria-label="所属课程" value={courseId ?? ''}
          onChange={event => onCourse(event.target.value || null)}>
          <option value="">未归类</option>
          <CourseOptions />
        </Select>
      </label>
    </>
  )
}
