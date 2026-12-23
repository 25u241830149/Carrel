// Carrel Study Studio ("学习工坊"):
// NotebookLM-inspired workspace for Course-level & Document-level
// Interactive Quizzes (Choice / Concept / Scenario) & Interactive Mind Maps,
// supporting multi-file + course-note source selection and built-in HCI local demo.

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { ActionDialog } from '../components/ActionDialog'
import { CourseOptions } from '../components/CourseFilter'
import { MoveToCourseDialog } from '../components/MoveToCourseDialog'
import { Select } from '../components/Select'
import { useModalA11y } from '../lib/useModalA11y'
import { textCache, useStore } from '../store'
import { activeRoute, authReady } from '../lib/providers'
import { allocateBudget } from '../lib/contextEngine'
import { currentDraft } from '../courses/questionDrafts'
import { uid } from '../lib/format'
import { capturePlacement, captureTargetNoteId } from '../notes/capture'
import type { NoteSourceCandidate } from '../notes/contracts'
import { useNoteUi } from '../notes/ui'
import {
  buildGradingPrompt,
  buildHciDemoMindMap,
  buildHciDemoQuiz,
  buildMindMapPrompt,
  buildQuizPrompt,
  gradeDemoSubjectiveAnswer,
  mapForDisplay,
  mindMapBranchToMarkdown,
  parseGradingResponse,
  parseMindMapResponse,
  parseQuizResponse,
  quizForDisplay,
  serializeStudioSources,
  type StudioSourceInput
} from './engine'
import type { MindMapArtifact, MindMapNode, QuizQuestion, QuizSet, StudySourceRef } from './types'
import { MindMapCanvas } from './MindMapCanvas'
import { QuizRunner } from './QuizRunner'
import { IconClose, IconFolderPin, IconMinus, IconPlus, IconTrash } from '../components/Icons'
import './studio.css'

type StudioTab = 'quiz' | 'mindmap'
type SavedItem = { kind: '题库' | '导图'; id: string; title: string }

function keepTabInStudio (event: KeyboardEvent<HTMLDivElement>) {
  if (event.key !== 'Tab' || event.defaultPrevented) return
  const controls = event.currentTarget.querySelectorAll<HTMLElement>(
    'button:enabled:not(.select-value), select:enabled, input:enabled, textarea:enabled, [tabindex="0"]'
  )
  const first = controls[0]
  const last = controls[controls.length - 1]
  if (event.target === (event.shiftKey ? first : last)) {
    event.preventDefault()
    const next = event.shiftKey ? last : first
    next.focus()
  }
}

function QuestionCount ({ label, value, max, onChange }: {
  label: string
  value: number
  max: number
  onChange: (count: number) => void
}) {
  const name = label + '题数量'
  return (
    <div className="studio-count">
      <span>{label}</span>
      <div className="studio-stepper">
        <button type="button" aria-label={'减少' + name} disabled={value <= 0} onClick={() => onChange(value - 1)}>
          <IconMinus size={12} />
        </button>
        <input type="number" aria-label={name} min={0} max={max} value={value}
          onChange={(e) => onChange(Math.max(0, Math.min(max, Number(e.target.value) || 0)))} />
        <button type="button" aria-label={'增加' + name} disabled={value >= max} onClick={() => onChange(value + 1)}>
          <IconPlus size={12} />
        </button>
      </div>
    </div>
  )
}

export function StudyStudio ({
  courseId,
  onCourseChange,
  initialFileId,
  variant = 'page',
  onClose
}: {
  courseId: string | null
  onCourseChange: (courseId: string | null) => void
  initialFileId?: string | null
  variant?: 'page' | 'modal'
  onClose?: () => void
}) {
  const files = useStore((s) => s.files)
  const notes = useStore((s) => s.notes)
  const quizzes = useStore((s) => s.quizzes)
  const mindMaps = useStore((s) => s.mindMaps)
  const connections = useStore((s) => s.connections)
  const activeModel = useStore((s) => s.activeModel)
  const runStudioAI = useStore((s) => s.runStudioAI)
  const saveQuiz = useStore((s) => s.saveQuiz)
  const updateQuizQuestion = useStore((s) => s.updateQuizQuestion)
  const deleteQuiz = useStore((s) => s.deleteQuiz)
  const saveMindMap = useStore((s) => s.saveMindMap)
  const deleteMindMap = useStore((s) => s.deleteMindMap)
  const setStudioCourse = useStore(s => s.setStudioCourse)
  const [pendingDelete, setPendingDelete] = useState<SavedItem | null>(null)
  const [moving, setMoving] = useState<SavedItem | null>(null)
  const [drafts, setDrafts] = useState<Record<string, Record<string, string>>>({})
  const openFile = useStore((s) => s.openFile)
  const setPage = useStore((s) => s.setPage)
  const focusOn = useStore((s) => s.focusOn)
  const selectNote = useStore((s) => s.selectNote)
  const setView = useStore((s) => s.setView)
  const sendQuestion = useStore((s) => s.sendQuestion)
  const ensureResource = useStore((s) => s.ensureResource)
  const insertCapture = useStore((s) => s.insertCapture)
  const notify = useStore((s) => s.notify)

  const courseFiles = useMemo(
    () => files.filter((f) => (f.courseId ?? null) === courseId),
    [files, courseId]
  )
  const courseNotes = useMemo(
    () => notes.filter((n) => (n.courseId ?? null) === courseId),
    [notes, courseId]
  )
  const courseQuizzes = useMemo(
    () => quizzes.filter((q) => (q.courseId ?? null) === courseId).map(quizForDisplay).sort((a, b) => b.updatedAt - a.updatedAt),
    [quizzes, courseId]
  )
  const courseMaps = useMemo(
    () => mindMaps.filter((m) => (m.courseId ?? null) === courseId).map(mapForDisplay).sort((a, b) => b.updatedAt - a.updatedAt),
    [mindMaps, courseId]
  )

  const [tab, setTab] = useState<StudioTab>('quiz')
  const [selectedFileIds, setSelectedFileIds] = useState<string[]>(() =>
    initialFileId ? [initialFileId] : courseFiles.slice(0, 3).map((f) => f.id)
  )
  const [selectedNoteIds, setSelectedNoteIds] = useState<string[]>([])
  const [choiceCount, setChoiceCount] = useState(2)
  const [conceptCount, setConceptCount] = useState(2)
  const [scenarioCount, setScenarioCount] = useState(2)
  const [focusTopic, setFocusTopic] = useState('')
  const [generating, setGenerating] = useState(false)
  const [gradingId, setGradingId] = useState<string | null>(null)
  const [activeQuizId, setActiveQuizId] = useState<string | null>(() => courseQuizzes[0]?.id ?? null)
  const [activeMapId, setActiveMapId] = useState<string | null>(() => courseMaps[0]?.id ?? null)

  const modal = variant === 'modal'
  const initialTab = useRef<HTMLButtonElement>(null)
  useModalA11y(modal, () => onClose?.())
  useEffect(() => {
    if (modal) initialTab.current?.focus({ preventScroll: true })
  }, [modal])

  // Keep selections synced if course changes
  useEffect(() => {
    setSelectedFileIds(initialFileId ? [initialFileId] : courseFiles.slice(0, 3).map((f) => f.id))
    setSelectedNoteIds([])
    setFocusTopic('')
  }, [courseId, initialFileId])

  useEffect(() => {
    if (!activeQuizId || !courseQuizzes.some((q) => q.id === activeQuizId)) {
      setActiveQuizId(courseQuizzes[0]?.id ?? null)
    }
  }, [activeQuizId, courseQuizzes])

  useEffect(() => {
    if (!activeMapId || !courseMaps.some((m) => m.id === activeMapId)) {
      setActiveMapId(courseMaps[0]?.id ?? null)
    }
  }, [activeMapId, courseMaps])

  const activeQuiz: QuizSet | null = courseQuizzes.find((q) => q.id === activeQuizId) ?? courseQuizzes[0] ?? null
  const activeMap: MindMapArtifact | null = courseMaps.find((m) => m.id === activeMapId) ?? courseMaps[0] ?? null
  const savedItems = tab === 'quiz' ? courseQuizzes : courseMaps
  const savedKind = tab === 'quiz' ? '题库' : '导图'
  const route = activeRoute(connections, activeModel)
  const isDemoModel = !route || route.connection.protocol === 'demo' || !authReady(route.connection)

  const gatherSources = async (): Promise<StudioSourceInput> => {
    if (isDemoModel) throw new Error('请先配置可用模型，或点击「HCI 演示样例」体验内置内容。')
    const pickedFiles = courseFiles.filter((f) => selectedFileIds.includes(f.id))
    const pickedNotes = courseNotes.filter((n) => selectedNoteIds.includes(n.id))
    const resolvedFiles: StudioSourceInput['files'] = []
    for (const file of pickedFiles) {
      let pages = textCache.get(file.id)
      if (!pages) {
        const loaded = await window.cs.getText(file.id).catch(() => null)
        if (loaded) {
          textCache.set(file.id, loaded)
          pages = loaded
        }
      }
      resolvedFiles.push({ id: file.id, name: file.name, pages: pages ?? [] })
    }
    const sources = {
      files: resolvedFiles,
      notes: pickedNotes.map((n) => ({ id: n.id, title: n.title || '未命名笔记', body: n.body }))
    }
    if (!serializeStudioSources(sources).trim()) throw new Error('请先选择有可读正文的课件或笔记。')
    return sources
  }

  const handleGenerateQuiz = async (overrideTopic?: string, forceDemo = false) => {
    setGenerating(true)
    try {
      if (forceDemo) {
        const demo = buildHciDemoQuiz(courseId, uid)
        saveQuiz(demo)
        setActiveQuizId(demo.id)
        setTab('quiz')
        notify('已加载 HCI 演示题库，未使用个人资料。')
        return
      }
      const sources = await gatherSources()
      const topic = overrideTopic ?? focusTopic
      const maxChars = allocateBudget(route?.model.contextWindow).studioMaxChars
      const prompt = buildQuizPrompt(sources, {
        counts: {
          choice: overrideTopic ? 1 : choiceCount,
          concept: overrideTopic ? 1 : conceptCount,
          scenario: overrideTopic ? 1 : scenarioCount
        },
        focusTopic: topic
      }, maxChars)
      const raw = await runStudioAI('你是一位严谨的大学课程助教，严格输出合法 JSON。', prompt)
      const parsed = parseQuizResponse(raw, sources, uid)
      const now = Date.now()
      const quiz: QuizSet = {
        id: uid(),
        courseId,
        title: parsed.title,
        sourceFileIds: sources.files.map((f) => f.id),
        sourceNoteIds: sources.notes.map((n) => n.id),
        questions: parsed.questions,
        createdAt: now,
        updatedAt: now
      }
      saveQuiz(quiz)
      setActiveQuizId(quiz.id)
      setTab('quiz')
      notify(`已生成 ${quiz.questions.length} 道自测题`)
    } catch (err) {
      notify((err as Error).message || '生成自测题库失败', 'error')
    } finally {
      setGenerating(false)
    }
  }

  const handleGenerateMindMap = async (forceDemo = false) => {
    setGenerating(true)
    try {
      if (forceDemo) {
        const demo = buildHciDemoMindMap(courseId, uid)
        saveMindMap(demo)
        setActiveMapId(demo.id)
        setTab('mindmap')
        notify('已加载 HCI 演示导图，未使用个人资料。')
        return
      }
      const sources = await gatherSources()
      const maxChars = allocateBudget(route?.model.contextWindow).studioMaxChars
      const prompt = buildMindMapPrompt(sources, focusTopic, maxChars)
      const raw = await runStudioAI('你是一位擅长梳理课程知识体系的大学助教，严格输出合法 JSON。', prompt)
      const parsed = parseMindMapResponse(raw, sources, uid)
      const now = Date.now()
      const map: MindMapArtifact = {
        id: uid(),
        courseId,
        title: parsed.title,
        sourceFileIds: sources.files.map((f) => f.id),
        sourceNoteIds: sources.notes.map((n) => n.id),
        root: parsed.root,
        createdAt: now,
        updatedAt: now
      }
      saveMindMap(map)
      setActiveMapId(map.id)
      setTab('mindmap')
      notify('已生成交互式知识脉络导图')
    } catch (err) {
      notify((err as Error).message || '生成知识导图失败', 'error')
    } finally {
      setGenerating(false)
    }
  }

  const handleSubmitSubjective = async (questionId: string, answer: string) => {
    if (!activeQuiz) return
    const q = activeQuiz.questions.find((item) => item.id === questionId)
    if (!q) return
    setGradingId(questionId)
    try {
      let grading
      if (activeQuiz.isDemo || isDemoModel) {
        grading = gradeDemoSubjectiveAnswer(q, answer)
      } else {
        const raw = await runStudioAI('你是一位严谨友善的大学助教，严格输出合法 JSON 评分。', buildGradingPrompt(q, answer))
        grading = parseGradingResponse(raw)
      }
      updateQuizQuestion(activeQuiz.id, questionId, { userAnswer: answer, grading })
    } catch (err) {
      notify((err as Error).message || 'AI 批改失败，已改用本地要点比对', 'error')
      updateQuizQuestion(activeQuiz.id, questionId, {
        userAnswer: answer,
        grading: gradeDemoSubjectiveAnswer(q, answer)
      })
    } finally {
      setGradingId(null)
    }
  }

  const handleOpenSource = async (source: StudySourceRef) => {
    if (source.kind === 'note') {
      if (!notes.some((n) => n.id === source.id)) {
        notify('来源笔记已移除，可在笔记回收站恢复。', 'error')
        return
      }
      selectNote(source.id)
      if (variant === 'modal') onClose?.()
      else setView('notes')
      return
    }
    const target = files.find((f) => f.id === source.id)
    if (!target) {
      notify('来源资料已移除，可在资料回收站恢复。', 'error')
      return
    }
    await openFile(target.id)
    if (source.page) setPage(target.id, source.page)
    if (source.quote) focusOn(target.id, source.page ?? 1, source.quote)
    onClose?.()
  }

  const handleAskInWorkspace = async (questionText: string, source?: StudySourceRef) => {
    const fileId = source?.kind === 'file' ? source.id : selectedFileIds[0]
    if (!fileId || !files.some((f) => f.id === fileId && !f.missing)) {
      notify('请先选择可打开的课件，再向 AI 提问。', 'error')
      return
    }
    await openFile(fileId)
    const state = useStore.getState()
    if (state.workspace.activeTab !== fileId) return
    if (source?.page) setPage(fileId, source.page)
    onClose?.()
    if (source?.kind !== 'file' || state.selection || state.workspace.contextScope === 'file') {
      if (currentDraft(state.questionDrafts, state.workspace)) {
        notify('当前会话有未发送的草稿，请处理后再追问。')
        return
      }
      state.setQuestionDraft(questionText)
      state.focusComposer()
      notify('问题已填入，请确认提问范围后发送。')
      return
    }
    void sendQuestion(questionText)
  }

  const saveMarkdownWithSource = async (markdown: string, source?: StudySourceRef, toast = '已沉淀到笔记') => {
    const state = useStore.getState()
    if (!state.workspace.activeNoteId && state.notes.length) {
      notify('请先打开一篇笔记，再保存内容。')
      return
    }
    const targetId = captureTargetNoteId(state.notes, state.workspace.activeNoteId, useNoteUi.getState().lastTargetNoteId)
    if (!targetId) {
      notify('请先新建一篇笔记', 'error')
      return
    }
    const candidates: NoteSourceCandidate[] = []
    let content = markdown
    if (source?.kind === 'file' && files.some((f) => f.id === source.id)) {
      const res = await ensureResource({ kind: 'document', sourceId: source.id, title: source.title })
      candidates.push({
        resourceId: res.id,
        selector: { type: 'document-text', page: source.page ?? 1, quote: { exact: source.quote || source.title } },
        relation: 'derived_from',
        selected: true
      })
      content += `\n\n[来源：${source.title}${source.page ? ` · 第 ${source.page} 页` : ''}](csref:NEW)`
    } else if (source?.kind === 'note' && notes.some((n) => n.id === source.id) && source.id !== targetId) {
      const res = await ensureResource({ kind: 'note', sourceId: source.id, title: source.title })
      candidates.push({
        resourceId: res.id,
        selector: { type: 'resource' },
        relation: 'references',
        selected: true
      })
      content += `\n\n[来源：${source.title}](csref:NEW)`
    }
    const placement = capturePlacement(state.notePositions[targetId], state.noteBlocks[targetId] ?? [])
    await insertCapture({
      targetNoteId: targetId,
      placement,
      contentMarkdown: content,
      sourceCandidates: candidates,
      operationId: uid()
    })
    notify(toast)
  }

  const handleSaveQuestionToNote = async (q: QuizQuestion) => {
    const lines = [
      `### 自测复盘：${q.prompt}`,
      q.scenario ? `\n> **情景**：${q.scenario}` : '',
      q.userAnswer ? `\n**我的作答**：${q.userAnswer}` : '',
      q.grading ? `\n**评估（${q.grading.score} 分）**：${q.grading.feedback}` : '',
      `\n**参考解析**：${q.referenceAnswer}`
    ].filter(Boolean)
    await saveMarkdownWithSource(lines.join('\n'), q.source, '已将题目与解析沉淀到笔记')
  }

  const handleSaveBranchToNote = async (node: MindMapNode) => {
    const md = mindMapBranchToMarkdown(node)
    await saveMarkdownWithSource(md, node.source, `已将「${node.label}」知识分支摘录到笔记`)
  }

  const toggleId = (list: string[], id: string, setter: (next: string[]) => void) => {
    setter(list.includes(id) ? list.filter((x) => x !== id) : [...list, id])
  }

  return (
    <div
      className={`studio-shell studio-${variant}`}
      role={modal ? 'dialog' : undefined}
      aria-modal={modal || undefined}
      aria-labelledby={modal ? 'studio-title' : undefined}
      onKeyDown={modal ? keepTabInStudio : undefined}
    >
      {moving && (
        <MoveToCourseDialog kind={moving.kind} title={moving.title} courseId={courseId}
          onMove={id => setStudioCourse(moving.kind === '题库' ? 'quiz' : 'mindmap', moving.id, id)}
          onClose={() => setMoving(null)} />
      )}
      {pendingDelete && (
        <ActionDialog
          danger
          title={`永久删除${pendingDelete.kind}？`}
          action="永久删除"
          onClose={() => setPendingDelete(null)}
          onConfirm={() => {
            setPendingDelete(null)
            if (pendingDelete.kind === '题库') deleteQuiz(pendingDelete.id)
            else deleteMindMap(pendingDelete.id)
          }}
        >
          <p className="action-subject">{pendingDelete.title}</p>
          <p>{pendingDelete.kind === '题库' ? '题目及答题记录' : '导图及所有分支'}将永久删除，无法恢复。原资料和笔记会保留。</p>
        </ActionDialog>
      )}
      {modal ? (
        <div className="studio-modal-head">
          <div className="studio-modal-title">
            <h3 id="studio-title">学习工坊</h3>
            <div className="seg seg-small" role="group" aria-label="学习方式">
              <button ref={initialTab} type="button" aria-pressed={tab === 'quiz'} onClick={() => setTab('quiz')}>
                自测题库 ({courseQuizzes.length})
              </button>
              <button type="button" aria-pressed={tab === 'mindmap'} onClick={() => setTab('mindmap')}>
                知识脉络导图 ({courseMaps.length})
              </button>
            </div>
          </div>
          <button type="button" className="icon-btn" aria-label="关闭学习工坊" title="关闭学习工坊" onClick={onClose}>
            <IconClose />
          </button>
        </div>
      ) : null}

      <div className="studio-grid">
        {/* Left Sidebar: Sources (Course Files + Course Notes) + Generator + Saved Artifacts */}
        <aside className="studio-side">
          {variant === 'page' ? (
            <div className="seg" role="tablist" style={{ width: '100%' }}>
              <button type="button" style={{ flex: 1 }} aria-pressed={tab === 'quiz'} onClick={() => setTab('quiz')}>
                自测题库
              </button>
              <button type="button" style={{ flex: 1 }} aria-pressed={tab === 'mindmap'} onClick={() => setTab('mindmap')}>
                知识导图
              </button>
            </div>
          ) : null}

          <section className="studio-side-sec">
            <label className="studio-sec-label studio-course">
              当前课程
              <Select className="select" aria-label="切换学习工坊课程" value={courseId ?? ''}
                disabled={generating || gradingId !== null}
                onChange={event => onCourseChange(event.target.value || null)}>
                <option value="">未归类</option>
                <CourseOptions />
              </Select>
            </label>
            <div className="studio-source-list">
              {courseFiles.map((f) => (
                <label key={f.id} className="studio-check-row">
                  <input
                    type="checkbox"
                    checked={selectedFileIds.includes(f.id)}
                    onChange={() => toggleId(selectedFileIds, f.id, setSelectedFileIds)}
                  />
                  <span className="studio-src-tag">课件</span>
                  <span className="studio-src-name">{f.name}</span>
                </label>
              ))}
              {courseNotes.map((n) => (
                <label key={n.id} className="studio-check-row">
                  <input
                    type="checkbox"
                    checked={selectedNoteIds.includes(n.id)}
                    onChange={() => toggleId(selectedNoteIds, n.id, setSelectedNoteIds)}
                  />
                  <span className="studio-src-tag is-note">笔记</span>
                  <span className="studio-src-name">{n.title || '未命名笔记'}</span>
                </label>
              ))}
              {courseFiles.length === 0 && courseNotes.length === 0 ? (
                <p className="studio-side-empty">暂无资料或笔记，可直接体验内置 HCI 演示样例。</p>
              ) : null}
            </div>
          </section>

          <section className="studio-side-sec">
            <input
              className="studio-topic-input"
              value={focusTopic}
              onChange={(e) => setFocusTopic(e.target.value)}
              placeholder="聚焦主题（可选，如：启发式评估）"
            />
            {tab === 'quiz' ? (
              <div className="studio-counts">
                <QuestionCount label="选择" value={choiceCount} max={6} onChange={setChoiceCount} />
                <QuestionCount label="概念" value={conceptCount} max={5} onChange={setConceptCount} />
                <QuestionCount label="情景" value={scenarioCount} max={4} onChange={setScenarioCount} />
              </div>
            ) : null}

            <div className="studio-gen-actions">
              <button
                type="button"
                className="btn btn-primary btn-small"
                aria-busy={generating}
                disabled={generating}
                onClick={() => (tab === 'quiz' ? void handleGenerateQuiz() : void handleGenerateMindMap())}
              >
                {generating ? '生成中…' : tab === 'quiz' ? '生成自测题库' : '生成知识导图'}
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-small"
                disabled={generating}
                title="无需模型密钥，直接载入人机交互（HCI）演示样例"
                onClick={() => (tab === 'quiz' ? void handleGenerateQuiz(undefined, true) : void handleGenerateMindMap(true))}
              >
                HCI 演示样例
              </button>
            </div>
            {isDemoModel ? <p className="hint">当前可体验内置 HCI 样例。使用所选资料生成内容需配置模型。</p> : null}
          </section>

          <section className="studio-side-sec studio-saved-sec">
            <div className="studio-sec-label">
              已保存{savedKind} ({savedItems.length})
            </div>
            <div className="studio-saved-list">
              {savedItems.length === 0 ? (
                <p className="studio-side-empty">点击上方生成，或载入 HCI 演示样例。</p>
              ) : savedItems.map(item => {
                const { id, title } = item
                const active = tab === 'quiz' ? activeQuiz : activeMap
                return (
                  <div key={id} className={`studio-saved-item${active?.id === id ? ' is-active' : ''}`}>
                    <button type="button" className="studio-saved-btn"
                      onClick={() => tab === 'quiz' ? setActiveQuizId(id) : setActiveMapId(id)}>
                      <span className="studio-saved-name">{title}</span>
                      {'questions' in item && <span className="studio-saved-meta">{item.questions.length} 题</span>}
                    </button>
                    <button type="button" className="icon-btn" aria-label={`修改${savedKind}归属`}
                      title={`修改${savedKind}「${title}」归属`} aria-haspopup="dialog"
                      onClick={() => setMoving({ kind: savedKind, id, title })}>
                      <IconFolderPin />
                    </button>
                    <button type="button" className="studio-saved-del icon-danger" aria-label={`删除${savedKind}`}
                      title={`删除${savedKind}「${title}」`} aria-haspopup="dialog"
                      onClick={() => setPendingDelete({ kind: savedKind, id, title })}>
                      <IconTrash />
                    </button>
                  </div>
                )
              })}
            </div>
          </section>
        </aside>

        {/* Right Main Canvas */}
        <main className="studio-main">
          {tab === 'quiz' ? (
            activeQuiz ? (
              <QuizRunner
                key={activeQuiz.id}
                quiz={activeQuiz}
                drafts={drafts[activeQuiz.id] ?? {}}
                onDraft={(id, value) => setDrafts(prev => ({
                  ...prev, [activeQuiz.id]: { ...prev[activeQuiz.id], [id]: value }
                }))}
                gradingId={gradingId}
                onSelectChoice={(qId, optIdx) => updateQuizQuestion(activeQuiz.id, qId, { userChoice: optIdx })}
                onSubmitSubjective={(qId, ans) => void handleSubmitSubjective(qId, ans)}
                onOpenSource={(src) => void handleOpenSource(src)}
                onAskQuestion={(q) => void handleAskInWorkspace(`请结合课件深入讲解这道题的核心考点与易错处：${q.prompt}`, q.source)}
                onSaveToNote={(q) => void handleSaveQuestionToNote(q)}
              />
            ) : (
              <div className="studio-blank">
                <h4>课程自测题库</h4>
                <p>勾选左侧课件与笔记，一键生成选择题、概念阐释题与具体情景主观题；每道题支持 AI 批改、原文溯源回跳与错题沉淀。</p>
                <div className="studio-blank-actions">
                  <button type="button" className="btn btn-primary" disabled={generating} onClick={() => void handleGenerateQuiz()}>
                    立即生成自测题库
                  </button>
                  <button type="button" className="btn" disabled={generating} onClick={() => void handleGenerateQuiz(undefined, true)}>
                    体验 HCI 演示题库
                  </button>
                </div>
              </div>
            )
          ) : (
            activeMap ? (
              <MindMapCanvas
                key={activeMap.id}
                artifact={activeMap}
                onOpenSource={(src) => void handleOpenSource(src)}
                onAskNode={(node) => void handleAskInWorkspace(`请结合课程资料详细讲解「${node.label}」的核心概念、应用场景与常见误区。`, node.source)}
                onQuizNode={(node) => void handleGenerateQuiz(node.label, Boolean(activeMap.isDemo))}
                onSaveBranchToNote={(node) => void handleSaveBranchToNote(node)}
              />
            ) : (
              <div className="studio-blank">
                <h4>交互式知识脉络导图</h4>
                <p>自动梳理多份课件与笔记的层级概念结构，支持缩放展开、点击节点查看出处回跳原文、针对节点出专项题或摘录进笔记。</p>
                <div className="studio-blank-actions">
                  <button type="button" className="btn btn-primary" disabled={generating} onClick={() => void handleGenerateMindMap()}>
                    立即生成知识导图
                  </button>
                  <button type="button" className="btn" disabled={generating} onClick={() => void handleGenerateMindMap(true)}>
                    体验 HCI 演示导图
                  </button>
                </div>
              </div>
            )
          )}
        </main>
      </div>
    </div>
  )
}
