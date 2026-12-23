// Navigation helpers shared by the capture feedback, tabs and switcher.

import { useStore } from '../store'
import { useNoteUi, type NewNoteRequest } from './ui'

/** Opens a note and asks the editor to place the caret (after the inserted block). */
export function openNoteAt (noteId: string, blockId?: string): void {
  const state = useStore.getState()
  if (!state.notes.some((note) => note.id === noteId)) return
  state.selectNote(noteId)
  if (state.view !== 'workspace' && state.view !== 'notes') state.setView('notes')
  useNoteUi.getState().requestFocus(noteId, blockId ? 'block' : 'end', blockId)
}

/** Only prepare the dialog. In particular, opening it must not change the active note or tabs. */
export function openNewNote (options: NewNoteRequest = {}) {
  const { view, courseId, workspace, files } = useStore.getState()
  const defaultCourse = view === 'course' ? courseId
    : view === 'workspace' ? files.find(file => file.id === workspace.activeTab)?.courseId : null
  useNoteUi.setState({ newNote: { courseId: defaultCourse ?? null, ...options } })
}
