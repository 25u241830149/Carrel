import { useState } from 'react'
import { useStore } from '../store'
import { formatTime } from '../lib/format'
import { currentTerm, groupCoursesByTerm, termOptions } from '../lib/terms'
import { recentActivity } from './CourseSelect'
import { IconChevronRight, IconDisclosure } from './Icons'
import { ActionDialog } from './ActionDialog'
import { Select } from './Select'
import '../pages-polish.css'

export function CoursesPage () {
  const courses = useStore((s) => s.courses)
  const files = useStore((s) => s.files)
  const sessions = useStore((s) => s.sessions)
  const notes = useStore((s) => s.notes)
  const openCourse = useStore((s) => s.openCourse)
  const createCourse = useStore((s) => s.createCourse)
  const [creating, setCreating] = useState(false)
  const [showArchived, setShowArchived] = useState(false)

  const active = courses.filter((course) => !course.archivedAt)
  const archived = courses.filter((course) => course.archivedAt)
  const termGroups = groupCoursesByTerm(active)
  const unfiledSessions = sessions.filter((session) => !session.courseId)
  const unfiledFiles = files.filter((file) => !file.courseId)
  const unfiledNotes = notes.filter((note) => !note.courseId)
  const allTermOptions = termOptions(courses.map((course) => course.term))

  const stats = (id: string) => {
    const owned = files.filter((file) => file.courseId === id)
    const threads = sessions.filter((session) => session.courseId === id)
    const pages = notes.filter((note) => (note.courseId ?? null) === id)
    return {
      files: owned.length,
      sessions: threads.length,
      notes: pages.length,
      recent: recentActivity(owned, threads, pages)
    }
  }

  const shelf = (list: typeof courses, isArchived = false) => (
    <div className="course-shelf-grid">
      {list.map((course) => {
        const row = stats(course.id)
        return (
          <button
            key={course.id}
            type="button"
            className={`course-shelf-card${isArchived ? ' is-archived' : ''}`}
            style={{ ['--spine-color' as string]: course.color }}
            onClick={() => openCourse(course.id)}
          >
            <div className="course-shelf-top">
              <img src="icons/feature-courses.png" className="course-shelf-icon" alt="" aria-hidden="true" />
              {course.term ? <span className="course-book-term">{course.term}</span> : null}
            </div>
            <h4 className="course-shelf-name">{course.name}</h4>
            <div className="course-shelf-stats">
              <div>
                <strong>{row.files}</strong>
                <span>资料</span>
              </div>
              <div>
                <strong>{row.sessions}</strong>
                <span>会话</span>
              </div>
              <div>
                <strong>{row.notes}</strong>
                <span>笔记</span>
              </div>
            </div>
            <div className="course-shelf-foot">
              <span className="muted">{row.recent ? `最近活动 ${formatTime(row.recent)}` : '尚未开始'}</span>
              <span className="course-shelf-enter">
                进入
                <IconChevronRight size={13} />
              </span>
            </div>
          </button>
        )
      })}
    </div>
  )

  return (
    <div className="page courses-page">
      <header className="page-head">
        <div>
          <h1>课程</h1>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}>
          新建课程
        </button>
      </header>

      {courses.length === 0 ? (
        <section className="empty-hero">
          <img src="icons/empty-courses.png" className="empty-spot-icon" alt="" />
          <h2>还没有课程</h2>
          <p>建一门课，把资料、会话和笔记放进去。</p>
          <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}>
            新建课程
          </button>
        </section>
      ) : (
        <>
          {termGroups.length ? (
            termGroups.map((group) => (
              <section key={group.key || 'unset'} className="section">
                <div className="section-head">
                  <h3>{group.label}</h3>
                </div>
                {shelf(group.items)}
              </section>
            ))
          ) : (
            <section className="section">
              <p className="muted">还没有进行中的课程。</p>
            </section>
          )}

          {unfiledSessions.length > 0 ? (
            <section className="section">
              <button type="button" className="course-unfiled" onClick={() => openCourse(null)}>
                <span className="course-unfiled-left">
                  <img src="icons/empty-library.png" className="course-unfiled-icon" alt="" aria-hidden="true" />
                  <span className="course-unfiled-main">
                    <span className="course-unfiled-count">未归类内容</span>
                    <span className="course-unfiled-hint">
                      {unfiledSessions.length} 场会话
                      {unfiledFiles.length > 0 ? ` · ${unfiledFiles.length} 份资料` : ''}
                      {unfiledNotes.length > 0 ? ` · ${unfiledNotes.length} 篇笔记` : ''}
                    </span>
                  </span>
                </span>
                <span className="muted course-unfiled-action">
                  <span>查看</span>
                  <IconChevronRight size={13} />
                </span>
              </button>
            </section>
          ) : null}

          {archived.length ? (
            <section className="section">
              <div className="section-head">
                <button type="button" className="link icon-label" aria-expanded={showArchived} onClick={() => setShowArchived((value) => !value)}>
                  已归档（{archived.length}）<IconDisclosure expanded={showArchived} size={14} />
                </button>
              </div>
              {showArchived ? shelf(archived, true) : null}
            </section>
          ) : null}
        </>
      )}

      {creating ? (
        <NewCourseDialog
          options={allTermOptions}
          onClose={() => setCreating(false)}
          onCreate={(name, term) => {
            const id = createCourse(name, term)
            openCourse(id)
          }}
        />
      ) : null}
    </div>
  )
}

function NewCourseDialog ({ options, onClose, onCreate }: {
  options: string[]
  onClose: () => void
  onCreate: (name: string, term: string) => void
}) {
  const [name, setName] = useState('')
  const [term, setTerm] = useState(currentTerm())

  return (
    <ActionDialog
      title="新建课程" action="创建" disabled={!name.trim()} onClose={onClose}
      onConfirm={() => {
        onCreate(name, term)
        onClose()
      }}
    >
      <label className="field">
        <span>名称</span>
        <input data-dialog-input value={name} onChange={(event) => setName(event.target.value)} placeholder="如 高等数学" />
      </label>
      <label className="field">
        <span>学期</span>
        <Select value={term} onChange={(event) => setTerm(event.target.value)} aria-label="学期">
          {options.map((item) => (
            <option key={item} value={item}>{item}</option>
          ))}
        </Select>
      </label>
    </ActionDialog>
  )
}
