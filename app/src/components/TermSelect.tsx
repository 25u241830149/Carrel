import { currentTerm, termOptions } from '../courses/terms'
import { Select } from './Select'

export function TermSelect ({ value, onChange }: {
  value: string
  onChange: (term: string) => void
}) {
  const today = new Date()
  const current = currentTerm(today)
  const options = termOptions(today)
  return (
    <label className="field">
      <span>学期</span>
      <Select className="term-select" value={value} onChange={event => onChange(event.target.value)} aria-label="学期">
        {options.map(term => (
          <option key={term} value={term}>{term === current ? `${term}（本学期）` : term}</option>
        ))}
        <option value="">不指定学期</option>
      </Select>
    </label>
  )
}
