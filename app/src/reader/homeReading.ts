import type { FileRec, WorkspaceState } from '../types'

/** The card follows the open tab, even when a different file was opened more recently. */
export function homeReading (files: FileRec[], { tabs, activeTab }: Pick<WorkspaceState, 'tabs' | 'activeTab'>) {
  const recentFiles = [...files].sort((a, b) => b.lastOpenedAt - a.lastOpenedAt).slice(0, 5)
  const active = activeTab && tabs.includes(activeTab) ? files.find(file => file.id === activeTab) : undefined
  const file = active ?? recentFiles[0]
  if (!file) return { recentFiles, file: undefined }
  if (file.missing) return { recentFiles, file, action: '重试' }
  if (!active) return { recentFiles, file, action: '重新打开' }
  return { recentFiles, file, action: file.kind === 'image' ? '继续查看' : '继续阅读' }
}
