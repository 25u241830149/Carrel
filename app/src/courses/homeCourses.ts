import type { Course, FileRec, Note, Session } from '../types'

/** Preserve shelf order and count each item once, even for large libraries. */
export function homeCourseCards (courses: Course[], files: FileRec[], sessions: Session[], notes: Note[]) {
  const cards = courses.filter(course => !course.archivedAt)
    .map(course => ({ course, files: 0, sessions: 0, notes: 0 }))
  const byId = new Map(cards.map(card => [card.course.id, card]))
  function count (id: string | null | undefined, key: 'files' | 'sessions' | 'notes') {
    const card = id && byId.get(id)
    if (card) card[key]++
  }
  for (const file of files) count(file.courseId, 'files')
  for (const session of sessions) if (!session.archivedAt) count(session.courseId, 'sessions')
  for (const note of notes) count(note.courseId, 'notes')
  return cards
}
