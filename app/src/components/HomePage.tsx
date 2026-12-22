import { documentResourceId, useStore } from '../store'
import { readingProgress } from '../reader/readingProgress'
import { formatTime, greeting } from '../lib/format'
import { DocIcon, TypeBadge } from './TypeBadge'
import { FilePreview } from './FilePreview'
import { HomeCourses } from './HomeCourses'
import { courseNameOf } from './CourseSelect'
import { IconChevronRight, IconPlus } from './Icons'
import '../pages-polish.css'

const plain = (body: string) => body.replace(/[#>*`\n\-[\]()]/g, ' ').replace(/\s+/g, ' ').trim()

export function HomePage () {
  const files = useStore((s) => s.files)
  const notes = useStore((s) => s.notes)
  const courses = useStore((s) => s.courses)
  const sessions = useStore((s) => s.sessions)
  const workspace = useStore((s) => s.workspace)
  const openFile = useStore((s) => s.openFile)
  const importDialog = useStore((s) => s.importDialog)
  const setView = useStore((s) => s.setView)
  const selectNote = useStore((s) => s.selectNote)
  const createNote = useStore((s) => s.createNote)
  const selectSession = useStore((s) => s.selectSession)

  const active = files.find((f) => f.id === workspace.activeTab)
  const recentFiles = [...files].sort((a, b) => b.lastOpenedAt - a.lastOpenedAt).slice(0, 5)
  const recentNotes = [...notes].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 3)
  const recentSessions = sessions
    .filter((session) => !session.archivedAt)
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, 3)
  const saved = useStore((s) => {
    const id = active && documentResourceId(s, active.id)
    return id ? s.readingStates?.[id] : undefined
  })
  const progress = active && readingProgress(active, workspace.pages[active.id], saved)

  return (
    <div className="page home">
      <header className="page-head home-head">
        <div>
          <h1>{greeting()}</h1>
          <p className="page-sub">
            {new Date().toLocaleDateString('zh-CN', { month: 'long', day: 'numeric' })} · {new Date().toLocaleDateString('zh-CN', { weekday: 'long' })}
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => void importDialog()}>
          导入资料
        </button>
      </header>

      {active && progress ? (
        <section className="continue-card">
          <div className="continue-thumb-stage">
            <FilePreview file={active} width={176} className="continue-thumb" />
          </div>
          <div className="continue-main">
            <h2>{active.name}</h2>
            <p className="continue-meta">
              {courseNameOf(active.courseId, courses)} · {progress.label} · 上次打开 {formatTime(active.lastOpenedAt)}
            </p>
            {progress.percent !== null && (
              <div className="progress" role="progressbar" aria-label="阅读进度" aria-valuetext={progress.text}
                aria-valuenow={progress.percent} aria-valuemin={0} aria-valuemax={100}>
                <span style={{ width: `${progress.percent}%` }} />
              </div>
            )}
            <div className="continue-actions">
              <button type="button" className="btn btn-primary" onClick={() => void openFile(active.id)}>
                {active.kind === 'image' ? '继续查看' : '继续阅读'}
              </button>
              {progress.text && <span className="continue-progress">{progress.text}</span>}
            </div>
          </div>
        </section>
      ) : (
        <section className="empty-hero home-empty">
          <img src="icons/empty-library.png" className="empty-spot-icon" alt="" />
          <h2>还没有打开的资料</h2>
          <p>导入课件或文章，读到哪里都会自动记住。</p>
          <button type="button" className="btn btn-primary" onClick={() => void importDialog()}>
            导入第一份资料
          </button>
        </section>
      )}

      <HomeCourses />

      <div className="home-grid">
        <div className="home-col">
          <section className="section">
            <div className="section-head">
              <h3>最近资料</h3>
              <button type="button" className="link" onClick={() => setView('library')}>
                全部资料
              </button>
            </div>
            {recentFiles.length === 0 ? null : (
              <ul className="file-list">
                {recentFiles.map((file) => (
                  <li key={file.id}>
                    <button type="button" className="file-row" onClick={() => void openFile(file.id)}>
                      <DocIcon kind={file.kind} size={22} />
                      <span className="file-name">{file.name}</span>
                      <TypeBadge kind={file.kind} ext={file.ext} />
                      <span className="file-meta">{formatTime(file.lastOpenedAt)}</span>
                      <IconChevronRight size={13} className="file-row-arrow" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="section">
            <div className="section-head">
              <h3>最近会话</h3>
            </div>
            {recentSessions.length === 0 ? (
              <p className="muted">还没有会话。</p>
            ) : (
              <ul className="note-list-compact">
                {recentSessions.map((session) => (
                  <li key={session.id}>
                    <button type="button" className="note-row" onClick={() => void selectSession(session.id)}>
                      <span className="note-row-title">{session.title}</span>
                      <span className="note-row-meta">
                        {courseNameOf(session.courseId, courses)} · {formatTime(session.updatedAt)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <aside className="section">
          <div className="section-head">
            <h3>最近笔记</h3>
            <button type="button" className="link" onClick={() => setView('notes')}>
              全部笔记
            </button>
          </div>
          {recentNotes.length === 0 ? (
            <p className="muted">还没有笔记。</p>
          ) : (
            <ul className="note-previews">
              {recentNotes.map((note) => (
                <li key={note.id}>
                  <button
                    type="button"
                    className={`note-preview${note.refs.length > 0 ? ' has-refs' : ''}`}
                    onClick={() => {
                      selectNote(note.id)
                      setView('notes')
                    }}
                  >
                    <span className="note-preview-title">{note.title || '未命名笔记'}</span>
                    <span className="note-preview-body">
                      {plain(note.body) || '尚未开始记录'}
                    </span>
                    <span className="note-preview-meta">
                      {formatTime(note.updatedAt)}
                      {note.refs.length > 0 ? ` · ${note.refs.length} 个来源` : ''}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <button type="button" className="link add-note" onClick={() => { createNote(); setView('notes') }}>
            <IconPlus size={13} />
            <span>新建笔记</span>
          </button>
        </aside>
      </div>
    </div>
  )
}
