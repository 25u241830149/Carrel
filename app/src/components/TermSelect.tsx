import {
  academicYearOptions, currentAcademicTerm, displayTerm, formatAcademicTerm, parseAcademicTerm, TERM_SEASONS
} from '../courses/terms'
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
  const current = currentAcademicTerm(today)
  const selected = parseAcademicTerm(value)
  const initial = parseAcademicTerm(original)
  const years = academicYearOptions(today, initial?.academicYear)
  const year = selected?.academicYear ?? (value ? 'custom' : '')
  const changeYear = (academicYear: string) => {
    if (academicYear === 'custom') onChange(original ?? '')
    else if (!academicYear) onChange('')
    else onChange(formatAcademicTerm({ academicYear, season: selected?.season ?? current.season }))
  }
  return (
    <div className="field">
      <span>学期</span>
      <div className="term-picker-row">
        <Select className="term-select" data-dialog-input aria-label="学年" value={year}
          onChange={event => changeYear(event.target.value)}>
          {years.map(item => <option key={item} value={item}>{item} 学年</option>)}
          {original && !initial && <option value="custom">{original}</option>}
          <option value="">不指定学期</option>
        </Select>
        <Select className="term-select" aria-label="春秋学期" value={selected?.season ?? ''} disabled={!selected}
          onChange={event => {
            const season = TERM_SEASONS.find(item => item.value === event.target.value)
            if (selected && season) onChange(formatAcademicTerm({ ...selected, season: season.value }))
          }}>
          {!selected && <option value="">—</option>}
          {TERM_SEASONS.map(item => (
            <option key={item.value} value={item.value}
              data-hint={markCurrent && year === current.academicYear && item.value === current.season ? '（本学期）' : undefined}>
              {item.label}
            </option>
          ))}
        </Select>
      </div>
    </div>
  )
}
