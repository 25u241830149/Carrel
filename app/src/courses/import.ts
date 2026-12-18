import type { View } from '../store'

/** Capture the destination before opening the file picker. Other views can retain a previous courseId. */
export function courseForImport ({ view, courseId }: { view: View; courseId: string | null }): string | null {
  return view === 'course' ? courseId : null
}
