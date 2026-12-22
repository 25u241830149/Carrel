import { useState } from 'react'
import { useStore } from '../store'
import { ActionDialog } from './ActionDialog'

function defaultTerm (): string {
  const now = new Date()
  const year = now.getFullYear()
  return now.getMonth() + 1 >= 8 ? `${year} 秋` : `${year} 春`
}

export function NewCourseDialog ({ onClose, onCreated }: {
  onClose: () => void
  onCreated?: (id: string) => void
}) {
  const createCourse = useStore((s) => s.createCourse)
  const [name, setName] = useState('')
  const [term, setTerm] = useState(defaultTerm())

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
      <label className="field">
        <span>学期</span>
        <input value={term} onChange={(event) => setTerm(event.target.value)} placeholder="如 2026 秋" />
      </label>
    </ActionDialog>
  )
}
