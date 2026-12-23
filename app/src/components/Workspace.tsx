import { useEffect, useMemo, useRef, useState, type SyntheticEvent } from 'react'
import { Panel, PanelGroup, PanelResizeHandle, type ImperativePanelHandle } from 'react-resizable-panels'
import { useStore } from '../store'
import { ReaderPane } from './ReaderPane'
import { AiPane } from './AiPane'
import { NotePane } from './NotePane'
import { RelationsDrawer } from './RelationsDrawer'
import { relationsForDocument } from '../shared/services/relations'
import { StudyStudio } from '../studio/StudyStudio'
import { useNoteUi } from '../notes/ui'

function PathName ({ name, onClick }: { name: string; onClick?: () => void }) {
  const [showName, setShowName] = useState(false)
  const showIfClipped = (event: SyntheticEvent<HTMLElement>) => {
    const label = event.currentTarget
    setShowName(label.scrollWidth > label.clientWidth)
  }
  const events = {
    onMouseEnter: showIfClipped,
    onMouseLeave: () => setShowName(false),
    onFocus: showIfClipped,
    onBlur: () => setShowName(false)
  }
  return (
    <span className="ws-name" onKeyDown={(event) => {
      if (event.key === 'Escape') setShowName(false)
    }}>
      {onClick
        ? <button type="button" className="ws-crumb" onClick={onClick} {...events}>{name}</button>
        : <span className="ws-file" tabIndex={0} {...events}>{name}</span>}
      {showName && <span className="ws-name-tip" aria-hidden="true">{name}</span>}
    </span>
  )
}

export function Workspace () {
  const workspace = useStore((s) => s.workspace)
  const files = useStore((s) => s.files)
  const courses = useStore((s) => s.courses)
  const sessions = useStore((s) => s.sessions)
  const messages = useStore((s) => s.messages)
  const notes = useStore((s) => s.notes)
  const annotations = useStore((s) => s.annotations)
  const resources = useStore((s) => s.resources)
  const anchors = useStore((s) => s.anchors)
  const links = useStore((s) => s.links)
  const openCourse = useStore((s) => s.openCourse)
  const setView = useStore((s) => s.setView)
  const saveStatus = useStore((s) => s.saveStatus)
  const importDialog = useStore((s) => s.importDialog)

  const file = files.find((f) => f.id === workspace.activeTab)
  const course = courses.find((item) => item.id === file?.courseId)
  const page = file ? workspace.pages[file.id] ?? 1 : 0
  const [relationsOpen, setRelationsOpen] = useState(false)
  // Undefined closes the modal, null browses unfiled work.
  const [studioCourse, setStudioCourse] = useState<string | null>()
  const studioOpen = studioCourse !== undefined

  const relationCount = useMemo(() => {
    if (!file) return 0
    const rel = relationsForDocument(file.id, { files, sessions, messages, notes, annotations, resources, anchors, links })
    return rel.sessions.length + rel.notes.length
  }, [file, files, sessions, messages, notes, annotations, resources, anchors, links])

  const readerRef = useRef<ImperativePanelHandle>(null)
  const aiRef = useRef<ImperativePanelHandle>(null)
  const notesRef = useRef<ImperativePanelHandle>(null)
  const [collapsed, setCollapsed] = useState({ reader: false, ai: false, notes: false })

  // A keyboard shortcut or the relations drawer can open a note while its pane is collapsed.
  useEffect(() => useNoteUi.subscribe((next, prev) => {
    if (next.focus && next.focus !== prev.focus && notesRef.current?.isCollapsed()) notesRef.current.expand()
  }), [])

  const resetLayout = () => {
    readerRef.current?.resize(46)
    aiRef.current?.resize(28)
    notesRef.current?.resize(26)
    readerRef.current?.expand()
    aiRef.current?.expand()
    notesRef.current?.expand()
  }

  return (
    <div className="workspace">
      <div className="ws-head">
        <div className="ws-path">
          <button type="button" className="ws-crumb" onClick={() => setView(course ? 'courses' : 'library')}>
            {course ? '课程' : '资料'}
          </button>
          {file ? (
            <>
              <span className="ws-sep">/</span>
              <PathName name={course?.name ?? '未归类'} onClick={() => course ? openCourse(course.id) : setView('library', 'unfiled')} />
              <span className="ws-sep">/</span>
              <PathName name={file.name} />
              <span className="ws-page">
                第 {page} 页，共 {file.pageCount || 1} 页
              </span>
            </>
          ) : (
            <span className="ws-page">没有打开的资料</span>
          )}
        </div>
        <div className="ws-actions">
          {saveStatus !== 'saved' ? (
            <span className={`save-state is-${saveStatus}`}>
              {saveStatus === 'saving' ? '保存中…' : '保存失败'}
            </span>
          ) : null}
          <button
            type="button"
            className={`btn btn-ghost btn-small ws-rel-btn${studioOpen ? ' is-active' : ''}`}
            aria-haspopup="dialog"
            aria-expanded={studioOpen}
            onClick={() => setStudioCourse(course?.id ?? null)}
          >
            学习工坊
          </button>
          <button
            type="button"
            className={`btn btn-ghost btn-small ws-rel-btn${relationsOpen ? ' is-active' : ''}`}
            onClick={() => setRelationsOpen((v) => !v)}
          >
            关联脉络
            {relationCount > 0 ? <span className="ws-rel-count">{relationCount}</span> : null}
          </button>
          <button type="button" className="btn btn-ghost btn-small" onClick={resetLayout}>
            重置布局
          </button>
          <button type="button" className="btn btn-small" onClick={() => void importDialog()}>
            导入资料
          </button>
        </div>
      </div>

      <PanelGroup direction="horizontal" autoSaveId="carrel-workspace" className="panes">
        <Panel
          ref={readerRef}
          defaultSize={46}
          minSize={18}
          collapsible
          collapsedSize={2.4}
          onCollapse={() => setCollapsed((value) => ({ ...value, reader: true }))}
          onExpand={() => setCollapsed((value) => ({ ...value, reader: false }))}
        >
          <ReaderPane collapsed={collapsed.reader} onExpand={() => readerRef.current?.expand()} onCollapse={() => readerRef.current?.collapse()} />
        </Panel>
        <PanelResizeHandle className="resize-handle" />
        <Panel
          ref={aiRef}
          defaultSize={28}
          minSize={18}
          collapsible
          collapsedSize={2.4}
          onCollapse={() => setCollapsed((value) => ({ ...value, ai: true }))}
          onExpand={() => setCollapsed((value) => ({ ...value, ai: false }))}
        >
          <AiPane collapsed={collapsed.ai} onExpand={() => aiRef.current?.expand()} onCollapse={() => aiRef.current?.collapse()} />
        </Panel>
        <PanelResizeHandle className="resize-handle" />
        <Panel
          ref={notesRef}
          defaultSize={26}
          minSize={18}
          collapsible
          collapsedSize={2.4}
          onCollapse={() => setCollapsed((value) => ({ ...value, notes: true }))}
          onExpand={() => setCollapsed((value) => ({ ...value, notes: false }))}
        >
          <NotePane collapsed={collapsed.notes} onExpand={() => notesRef.current?.expand()} onCollapse={() => notesRef.current?.collapse()} />
        </Panel>
      </PanelGroup>
      <RelationsDrawer open={relationsOpen} onClose={() => setRelationsOpen(false)} />
      {studioOpen ? (
        <div className="studio-modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) setStudioCourse(undefined) }}>
          <StudyStudio
            courseId={studioCourse}
            onCourseChange={setStudioCourse}
            initialFileId={studioCourse === file?.courseId ? file?.id : null}
            variant="modal"
            onClose={() => setStudioCourse(undefined)}
          />
        </div>
      ) : null}
    </div>
  )
}
