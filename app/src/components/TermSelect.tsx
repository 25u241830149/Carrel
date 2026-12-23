import { currentTerm, displayTerm, termOptions } from '../courses/terms'
import { Select } from './Select'

export function CourseTermBadge ({ term }: { term?: string }) {
  const label = displayTerm(term)
  return label ? <span className="course-book-term">{label}</span> : null
}

export function TermSelect ({ value, onChange, original, markCurrent = false }: {
  value: string
  onChange: (term: string) => void
  original?: string
  markCurrent?: boolean
}) {
  const today = new Date()
  const current = currentTerm(today)
  const options = termOptions(today)
  // Keep an out-of-range year or custom label selectable until the user saves.
  if (original && !options.includes(original)) options.unshift(original)
  return (
    <label className="field">
      <span>学期</span>
      <Select className="term-select" data-dialog-input value={value} onChange={event => onChange(event.target.value)} aria-label="学期">
        {options.map(term => (
          <option key={term} value={term} data-hint={markCurrent && term === current ? '（本学期）' : undefined}>
            {term}
          </option>
        ))}
        <option value="">不指定学期</option>
      </Select>
    </label>
  )
}
