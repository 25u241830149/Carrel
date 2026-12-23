import { useState } from 'react'
import { useStore } from '../store'
import { ActionDialog } from './ActionDialog'
import { CourseOptions, useCourseOptions } from './CourseFilter'
import { Select } from './Select'

export function MoveToCourseDialog ({ kind, title, courseId, onMove, onClose }: {
  kind: '会话' | '题库' | '导图'
  title: string
  courseId: string | null
  onMove: (next: string | null) => void
  onClose: () => void
}) {
  const [target, setTarget] = useState(courseId ?? '')
  const notify = useStore(s => s.notify)
  const course = useCourseOptions().find(c => c.id === target)
  return (
    <ActionDialog
      title={`修改${kind}归属`} action="保存" onClose={onClose}
      disabled={target === (courseId ?? '') || Boolean(target && !course)}
      onConfirm={() => {
        onMove(target || null)
        onClose()
        notify(`${kind}已移至「${course?.label ?? '未归类'}」`)
      }}
    >
      <p className="action-subject">{title}</p>
      <label className="field">
        <span>所属课程</span>
        <Select data-dialog-input aria-label="所属课程" value={target} onChange={event => setTarget(event.target.value)}>
          <option value="">未归类</option>
          <CourseOptions />
        </Select>
      </label>
      <p>只修改{kind}归属，关联资料和笔记的归属保持不变。</p>
    </ActionDialog>
  )
}
