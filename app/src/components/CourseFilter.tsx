import { useMemo } from 'react'
import { courseOptions } from '../courses/classification'
import { useStore } from '../store'
import { Select } from './Select'

export function useCourseOptions () {
  const courses = useStore(s => s.courses)
  return useMemo(() => courseOptions(courses), [courses])
}

export function CourseOptions () {
  return useCourseOptions().map(item => <option key={item.id} value={item.id}>{item.label}</option>)
}

export function CourseFilter ({ value, onChange, kind, className = '' }: {
  value: string
  onChange: (value: string) => void
  kind: '资料' | '笔记'
  className?: string
}) {
  return (
    <Select className={`course-filter ${className}`} value={value} aria-label="按课程筛选"
      onChange={event => onChange(event.target.value)}>
      <option value="all">全部{kind}</option>
      <option value="filed">已归类</option>
      <option value="unfiled">未归类</option>
      <CourseOptions />
    </Select>
  )
}
