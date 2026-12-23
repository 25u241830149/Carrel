import { useState } from 'react'
import { currentTerm } from '../courses/terms'
import { useStore } from '../store'
import { ActionDialog } from './ActionDialog'
import { TermSelect } from './TermSelect'

export function NewCourseDialog ({ onClose, onCreated }: {
  onClose: () => void
  onCreated?: (id: string) => void
}) {
  const createCourse = useStore((s) => s.createCourse)
  const [name, setName] = useState('')
  const [term, setTerm] = useState(currentTerm)

  return (
    <ActionDialog
      title="新建课程" action="创建" disabled={!name.trim()} onClose={onClose}
      onConfirm={() => {
        const id = createCourse(name, term)
        onCreated?.(id)
        onClose()
      }}
    >
      <label className="field">
        <span>名称</span>
        <input data-dialog-input value={name} onChange={(event) => setName(event.target.value)} placeholder="如 高等数学" />
      </label>
      <TermSelect value={term} onChange={setTerm} markCurrent />
    </ActionDialog>
  )
}
