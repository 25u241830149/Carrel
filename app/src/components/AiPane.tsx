import { Fragment, useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react'
import { textCache, useStore } from '../store'
import type { ChatMessage, ContextScope } from '../types'
import { activeRoute, authReady, modelOptions, supportsImage, supportsTools } from '../lib/providers'
import { isPdfMode } from '../lib/office'
import { renderAnswer } from '../lib/markdown'
import { allocateBudget, estimateSourceFootprint, formatTokenCount } from '../lib/contextEngine'
import { Popover } from './Popover'
import { IconChevronRight, IconPlus } from './Icons'
import { courseNameOf } from './CourseSelect'
import { notesLinkedToMessage } from '../shared/services/relations'
// >>> integration:note-capture-editing
import { formatTime, uid } from '../lib/format'
import { capturePlacement, captureTargetNoteId, stripCiteMarkers } from '../notes/capture'
import { stripCiteLines } from '../lib/verify'
import { CaptureDraftPanel } from '../notes/CaptureDraftPanel'
import { useNoteUi } from '../notes/ui'
import type { NoteSourceCandidate } from '../notes/contracts'
// <<< integration:note-capture-editing

const SCOPE_LABEL: Record<ContextScope, string> = {
  selection: '选中内容 + 当前页',
  page: '当前页',
  file: '当前文件'
}

export function AiPane ({ collapsed, onExpand, onCollapse }: {
  collapsed: boolean
  onExpand: () => void
  onCollapse: () => void
}) {
  const messages = useStore((s) => s.messages)
  const streaming = useStore((s) => s.streaming)
  const connections = useStore((s) => s.connections)
  const activeModel = useStore((s) => s.activeModel)
  const workspace = useStore((s) => s.workspace)
  const files = useStore((s) => s.files)
  const notes = useStore((s) => s.notes)
  const sessions = useStore((s) => s.sessions)
  const courses = useStore((s) => s.courses)
  const selection = useStore((s) => s.selection)
  const composerFocus = useStore((s) => s.composerFocus)
  const compactingSessionId = useStore((s) => s.compactingSessionId)
  const sendQuestion = useStore((s) => s.sendQuestion)
  const stopAnswer = useStore((s) => s.stopAnswer)
  const newSession = useStore((s) => s.newSession)
  const selectSession = useStore((s) => s.selectSession)
  const setSessionScope = useStore((s) => s.setSessionScope)
  const setSessionNoteScope = useStore((s) => s.setSessionNoteScope)
  const setSessionIncludeAnnotations = useStore((s) => s.setSessionIncludeAnnotations)
  const compactSession = useStore((s) => s.compactSession)
  const clearSessionSummary = useStore((s) => s.clearSessionSummary)
  const resetSessionContext = useStore((s) => s.resetSessionContext)
  const setAutoCompact = useStore((s) => s.setAutoCompact)
  const setEnableStudyTools = useStore((s) => s.setEnableStudyTools)
  const setEnableWebSearch = useStore((s) => s.setEnableWebSearch)
  const setContextScope = useStore((s) => s.setContextScope)
  const setActiveModel = useStore((s) => s.setActiveModel)
  const setAttachPageImage = useStore((s) => s.setAttachPageImage)
  const setSelection = useStore((s) => s.setSelection)
  const openSettings = useStore((s) => s.openSettings)

  const [input, setInput] = useState('')
  const [sessionQuery, setSessionQuery] = useState('')
  const [summaryExpanded, setSummaryExpanded] = useState(false)
  const listRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)

  const activeFile = files.find((file) => file.id === workspace.activeTab)
  const page = activeFile ? workspace.pages[activeFile.id] ?? 1 : 1
  const active = activeRoute(connections, activeModel)
  // Only configured services belong in the picker; the rest are set up from 设置 → 模型服务.
  const options = modelOptions(connections.filter((connection) => authReady(connection)))
  const scope = workspace.contextScope
  const activeSession = sessions.find((session) => session.id === workspace.activeSessionId)
  const courseSessions = activeFile
    ? sessions
        .filter((session) => !session.archivedAt && session.scopeFileIds.includes(activeFile.id))
        .sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || b.updatedAt - a.updatedAt)
    : []
  const keyword = sessionQuery.trim().toLowerCase()
  const visibleSessions = keyword
    ? courseSessions.filter((session) => session.title.toLowerCase().includes(keyword))
    : courseSessions
  const thread = workspace.activeSessionId
    ? messages.filter((message) => message.sessionId === workspace.activeSessionId)
    : []
  const last = thread[thread.length - 1]
  const latestReceiptMsg = [...thread].reverse().find((m) => m.role === 'assistant' && m.contextReceipt)
  const latestReceipt = latestReceiptMsg?.contextReceipt
  const latestUsage = latestReceiptMsg?.usage
  const modelBudget = allocateBudget(active?.model.contextWindow)
  const autoCompact = workspace.autoCompact ?? false
  const enableStudyTools = workspace.enableStudyTools ?? true
  const enableWebSearch = workspace.enableWebSearch ?? true
  const modelSupportsTools = Boolean(active && active.connection.protocol !== 'demo' && supportsTools(active.model))
  const modelSupportsWebSearch = Boolean(active && active.connection.protocol !== 'demo')
  const isCompacting = Boolean(activeSession && compactingSessionId === activeSession.id)

  const scopedFileIds = activeSession?.scopeFileIds ?? (activeFile ? [activeFile.id] : [])
  const scopedNoteIds = activeSession?.scopeNoteIds ?? []
  const footprint = estimateSourceFootprint({
    files: scopedFileIds
      .map((fid) => files.find((f) => f.id === fid))
      .filter((f): f is NonNullable<typeof f> => Boolean(f))
      .map((f) => ({ id: f.id, name: f.name, pages: textCache.get(f.id) ?? [] })),
    notes: scopedNoteIds
      .map((nid) => notes.find((n) => n.id === nid))
      .filter((n): n is NonNullable<typeof n> => Boolean(n))
      .map((n) => ({ id: n.id, title: n.title || '未命名笔记', body: n.body })),
    contextWindow: active?.model.contextWindow
  })
  const liveTokens = latestUsage?.inputTokens ?? latestReceipt?.estimatedInputTokens ?? Math.min(modelBudget.contextWindow, footprint.totalTokens)
  const liveWindow = latestReceipt?.contextWindow ?? modelBudget.contextWindow
  const liveRatio = Math.min(1, liveTokens / Math.max(1, liveWindow))
  const uncompactedCount = (() => {
    if (!activeSession) return 0
    const valid = thread.filter((m) => m.content.trim() && m.status !== 'error')
    let start = 0
    if (activeSession.contextResetAfterId) {
      const idx = valid.findIndex((m) => m.id === activeSession.contextResetAfterId)
      if (idx >= 0) start = idx + 1
    }
    let slice = valid.slice(start)
    if (activeSession.summaryUpToId) {
      const idx = slice.findIndex((m) => m.id === activeSession.summaryUpToId)
      if (idx >= 0) slice = slice.slice(idx + 1)
    }
    return Math.max(0, slice.length - 4)
  })()

  useEffect(() => {
    if (composerFocus > 0) inputRef.current?.focus()
  }, [composerFocus])

  useEffect(() => {
    const list = listRef.current
    if (!list) return
    const nearBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 160
    if (nearBottom) list.scrollTop = list.scrollHeight
  }, [last?.content, thread.length])

  const send = () => {
    const question = input.trim()
    if (!question) return
    setInput('')
    if (inputRef.current) inputRef.current.style.height = 'auto'
    void sendQuestion(question)
  }

  if (collapsed) {
    return (
      <button type="button" className="pane-rail" onClick={onExpand} title="展开 AI 学习助手">
        <span>AI 学习助手</span>
      </button>
    )
  }

  return (
    <section className="pane ai-pane">
      <div className="pane-head">
        <span className="pane-title">AI 学习助手</span>
        <Popover
          align="right"
          width={300}
          trigger={() => (
            <span className="model-chip">
              {active ? `${active.connection.name} · ${active.model.displayName}` : '选择模型'}
            </span>
          )}
        >
          {options.map(({ connection, model }, index) => {
            const first = options[index - 1]?.connection.id !== connection.id
            return (
              <Fragment key={`${connection.id}/${model.modelId}`}>
                {first ? <p className="menu-group">{connection.name}</p> : null}
                <button
                  type="button"
                  className={`menu-item${connection.id === active?.connection.id && model.modelId === active.model.modelId ? ' is-active' : ''}`}
                  onClick={() => {
                    if (!authReady(connection)) {
                      openSettings(connection.id)
                      return
                    }
                    setActiveModel(connection.id, model.modelId)
                  }}
                >
                  <span className="menu-name">{model.displayName}</span>
                  <span className="menu-meta">{authReady(connection) ? '' : '未配置'}</span>
                </button>
              </Fragment>
            )
          })}
          <div className="menu-sep" />
          <button type="button" className="menu-item" onClick={() => openSettings()}>
            管理模型服务…
          </button>
        </Popover>
        <span className="tool-spacer" />
        <button type="button" className="icon-btn" title="收起 AI 区" aria-label="收起 AI 区" onClick={onCollapse}>
          <IconChevronRight />
        </button>
      </div>

      <div className="session-strip">
        <span className="context-label">会话</span>
        <Popover
          align="left"
          width={340}
          dismissOnClick
          trigger={() => (
            <span className="session-chip">
              <span className="session-chip-title">{activeSession?.title ?? '新会话'}</span>
              <span aria-hidden="true">▾</span>
            </span>
          )}
        >
          <button type="button" className="menu-item" onClick={() => newSession()}>
            <span className="menu-name">新建会话</span>
            <span className="menu-meta">＋</span>
          </button>
          <div className="menu-sep" />
          <input
            className="session-search"
            value={sessionQuery}
            onChange={(event) => setSessionQuery(event.target.value)}
            placeholder="搜索会话"
            aria-label="搜索会话"
          />
          {visibleSessions.length === 0 ? (
            <p className="menu-group">还没有会话</p>
          ) : (
            visibleSessions.map((session) => (
              <button
                key={session.id}
                type="button"
                className={`menu-item session-menu-item${session.id === workspace.activeSessionId ? ' is-active' : ''}`}
                onClick={() => void selectSession(session.id)}
              >
                <span className="menu-name">{session.pinned ? '· ' : ''}{session.title}</span>
                <span className="menu-meta">{courseNameOf(session.courseId, courses)} · {formatTime(session.updatedAt)}</span>
              </button>
            ))
          )}
        </Popover>
        <button type="button" className="icon-btn" title="新建会话" aria-label="新建会话" onClick={() => newSession()}>
          <IconPlus />
        </button>
        {activeFile && activeSession ? (() => {
          const sameCourseFiles = files.filter((f) => (f.courseId ?? null) === (activeFile.courseId ?? null))
          const sameCourseNotes = notes.filter((n) => (n.courseId ?? null) === (activeFile.courseId ?? null) || n.id === workspace.activeNoteId)
          const scopedCount = activeSession.scopeFileIds.length + scopedNoteIds.length
          const includeAnnotations = activeSession.includeAnnotations ?? true
          const modeHint = footprint.willRetrieve ? '智能召回' : '全文缓存'
          return (
            <Popover
              align="right"
              width={300}
              trigger={() => (
                <span className="multi-src-trigger" title="勾选参与本会话的课程资料、笔记与批注">
                  资料范围 ({scopedCount})
                </span>
              )}
            >
              <div className="ctx-cap-head">
                <span>已选体量 ~{formatTokenCount(footprint.totalTokens)} / {formatTokenCount(footprint.budget.sourceBudget)}</span>
                <span className={`ctx-mode-pill${footprint.willRetrieve ? ' is-rag' : ''}`}>{modeHint}</span>
              </div>
              <div className="ctx-bar"><span style={{ width: `${Math.round(footprint.ratio * 100)}%` }} /></div>
              <p className="menu-group">课程资料</p>
              <div className="multi-src-list">
                {sameCourseFiles.map((f) => {
                  const checked = activeSession.scopeFileIds.includes(f.id)
                  const isCurrent = f.id === activeFile.id
                  const cachedPages = textCache.get(f.id)
                  const fileEst = footprint.perFile[f.id]
                  const sizeLabel = fileEst
                    ? `~${formatTokenCount(fileEst)}`
                    : cachedPages?.length
                      ? `${cachedPages.length} 页`
                      : f.pageCount ? `${f.pageCount} 页` : ''
                  return (
                    <label key={f.id} className="multi-src-row">
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={isCurrent && checked && activeSession.scopeFileIds.length === 1}
                        onChange={(e) => {
                          const next = e.target.checked
                            ? [...activeSession.scopeFileIds, f.id]
                            : activeSession.scopeFileIds.filter((id) => id !== f.id)
                          if (next.length > 0) setSessionScope(activeSession.id, next)
                        }}
                      />
                      <span className="multi-src-name">{f.name}</span>
                      {sizeLabel ? <span className="multi-src-size">{sizeLabel}</span> : null}
                    </label>
                  )
                })}
              </div>
              {sameCourseNotes.length > 0 ? (
                <>
                  <p className="menu-group">个人笔记</p>
                  <div className="multi-src-list">
                    {sameCourseNotes.map((n) => {
                      const checked = scopedNoteIds.includes(n.id)
                      const noteEst = footprint.perNote[n.id]
                      return (
                        <label key={n.id} className="multi-src-row">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              const next = e.target.checked
                                ? [...scopedNoteIds, n.id]
                                : scopedNoteIds.filter((id) => id !== n.id)
                              setSessionNoteScope(activeSession.id, next)
                            }}
                          />
                          <span className="multi-src-name">{n.title || '未命名笔记'}</span>
                          {noteEst ? <span className="multi-src-size">~{formatTokenCount(noteEst)}</span> : null}
                        </label>
                      )
                    })}
                  </div>
                </>
              ) : null}
              <div className="menu-sep" />
              <label className="multi-src-row">
                <input
                  type="checkbox"
                  checked={includeAnnotations}
                  onChange={(e) => setSessionIncludeAnnotations(activeSession.id, e.target.checked)}
                />
                <span className="multi-src-name">附带当前页批注与高亮</span>
              </label>
            </Popover>
          )
        })() : null}
      </div>

      <div className="chat" ref={listRef}>
        {thread.length === 0 ? (
          <div className="chat-empty">
            <div className="ai-welcome">
              <img src="icons/feature-citation.png" className="ai-welcome-icon" alt="" aria-hidden="true" />
              <h4>围绕当前课件提问</h4>
              <p>每个回答都会核对原文页码，点击出处即可跳回左侧高亮。</p>
              <div className="ai-welcome-pillars">
                <span>
                  <img src="icons/feature-reader.png" alt="" aria-hidden="true" />
                  划词直问
                </span>
                <span>
                  <img src="icons/feature-citation.png" alt="" aria-hidden="true" />
                  出处核验
                </span>
                <span>
                  <img src="icons/feature-backlink.png" alt="" aria-hidden="true" />
                  回溯笔记
                </span>
              </div>
            </div>
            <div className="suggestions">
              {['解释这一页的核心概念', '这一页有哪些容易混淆的地方', '帮我总结本页要点'].map((question) => (
                <button key={question} type="button" disabled={!activeFile} onClick={() => void sendQuestion(question)}>
                  {question}
                </button>
              ))}
            </div>
          </div>
        ) : (
          thread.map((message) => (
            <Fragment key={message.id}>
              <Message message={message} />
              {activeSession?.contextResetAfterId === message.id ? (
                <div className="ctx-reset-divider">
                  <span>以下开启新上下文</span>
                  <button
                    type="button"
                    className="link"
                    onClick={() => resetSessionContext(activeSession.id, null)}
                  >
                    撤销
                  </button>
                </div>
              ) : null}
            </Fragment>
          ))
        )}
      </div>

      <div className="composer">
        {selection && activeFile && selection.fileId === activeFile.id ? (
          <div className="ctx-row">
            <span className="ctx-chip">
              第 {page} 页 · 选中 {selection.text.length} 字
              <button type="button" aria-label="移除选中内容" onClick={() => setSelection(null)}>
                ✕
              </button>
            </span>
          </div>
        ) : null}
        <div className="composer-box">
          <textarea
            ref={inputRef}
            rows={2}
            value={input}
            disabled={!activeFile}
            placeholder={activeFile ? `针对第 ${page} 页提问` : '先打开一份资料'}
            onChange={(event) => {
              setInput(event.target.value)
              event.target.style.height = 'auto'
              event.target.style.height = `${Math.min(150, event.target.scrollHeight)}px`
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault()
                send()
              }
            }}
          />
          <div className="composer-foot">
            <div className="composer-meta">
              {isPdfMode(activeFile) && supportsImage(active?.model) ? (
                <label className="image-toggle">
                  <input
                    type="checkbox"
                    checked={workspace.attachPageImage}
                    onChange={(event) => setAttachPageImage(event.target.checked)}
                  />
                  附本页截图
                </label>
              ) : null}
              <label
                className={`image-toggle web-toggle${!modelSupportsWebSearch ? ' is-muted' : ''}`}
                title={modelSupportsWebSearch ? (enableWebSearch ? '已开启联网搜索' : '已关闭联网搜索') : '当前模型不支持联网搜索'}
              >
                <input
                  type="checkbox"
                  checked={enableWebSearch}
                  disabled={!modelSupportsWebSearch}
                  onChange={(event) => setEnableWebSearch(event.target.checked)}
                />
                联网搜索
              </label>
              <Popover
                align="left"
                width={230}
                trigger={() => (
                  <span
                    className="scope-btn"
                    title={activeFile ? `当前上下文：${activeFile.name} · 第 ${page} 页` : '选择上下文范围'}
                  >
                    {activeFile ? `第 ${page} 页 · ${SCOPE_LABEL[scope]} ▾` : `${SCOPE_LABEL[scope]} ▾`}
                  </span>
                )}
              >
                {(['selection', 'page', 'file'] as ContextScope[]).map((item) => (
                  <button
                    key={item}
                    type="button"
                    className={`menu-item${scope === item ? ' is-active' : ''}`}
                    onClick={() => setContextScope(item)}
                  >
                    <span className="menu-name">{SCOPE_LABEL[item]}</span>
                    {scope === item ? <span className="menu-check">✓</span> : null}
                  </button>
                ))}
              </Popover>
              <Popover
                align="right"
                width={300}
                trigger={() => (
                  <span
                    className={`ctx-meter-btn${liveRatio >= 0.78 ? ' is-warn' : ''}`}
                    title="查看上下文用量、对话压缩与自主翻页设置"
                  >
                    上下文 {formatTokenCount(liveTokens)}/{formatTokenCount(liveWindow)}
                  </span>
                )}
              >
                <div className="ctx-pop">
                  <div className="ctx-cap-head">
                    <span>上下文预算（{Math.round(liveRatio * 100)}%）</span>
                    <span className={`ctx-mode-pill${latestReceipt?.mode === 'retrieved' ? ' is-rag' : ''}`}>
                      {latestReceipt
                        ? latestReceipt.mode === 'full'
                          ? (latestReceipt.prefixCached ? '全文缓存' : '全文')
                          : latestReceipt.mode === 'retrieved'
                            ? '智能召回'
                            : latestReceipt.mode === 'selection'
                              ? '划选聚焦'
                              : '当前页'
                        : (scope === 'file' ? (footprint.willRetrieve ? '将智能召回' : '将全文缓存') : SCOPE_LABEL[scope])}
                    </span>
                  </div>
                  <div className="ctx-bar"><span style={{ width: `${Math.round(liveRatio * 100)}%` }} /></div>
                  {latestReceipt ? (
                    <div className="ctx-stats">
                      <div><span>资料</span><strong>{latestReceipt.pagesIncluded}/{latestReceipt.pagesTotal} 页{latestReceipt.noteCount ? ` · ${latestReceipt.noteCount} 笔记` : ''}</strong></div>
                      <div><span>历史</span><strong>{latestReceipt.historyMessages} 条{latestReceipt.hasSummary ? ' + 摘要' : ''}{latestReceipt.historyDropped ? `（省 ${latestReceipt.historyDropped} 条）` : ''}</strong></div>
                      {latestUsage?.inputTokens ? (
                        <div>
                          <span>上轮真实用量</span>
                          <strong>
                            输入 {formatTokenCount(latestUsage.inputTokens)}
                            {latestUsage.outputTokens ? ` · 输出 ${formatTokenCount(latestUsage.outputTokens)}` : ''}
                            {latestUsage.cachedInputTokens ? ` · 缓存 ${formatTokenCount(latestUsage.cachedInputTokens)}` : ''}
                          </strong>
                        </div>
                      ) : null}
                    </div>
                  ) : (
                    <p className="ctx-pop-hint">按当前模型窗口（{formatTokenCount(liveWindow)}）自动分配资料与历史配额。</p>
                  )}

                  <div className="menu-sep" />
                  <div className="ctx-actions">
                    <button
                      type="button"
                      className="btn btn-small"
                      disabled={!activeSession || isCompacting || uncompactedCount === 0}
                      onClick={() => activeSession && void compactSession(activeSession.id)}
                    >
                      {isCompacting ? '正在压缩…' : `压缩早期对话${uncompactedCount > 0 ? ` (${uncompactedCount})` : ''}`}
                    </button>
                    <button
                      type="button"
                      className="btn btn-small"
                      disabled={!activeSession || thread.length === 0}
                      onClick={() => {
                        if (!activeSession) return
                        const atEnd = activeSession.contextResetAfterId === thread[thread.length - 1]?.id
                        resetSessionContext(activeSession.id, atEnd ? null : undefined)
                      }}
                    >
                      {activeSession && thread.length > 0 && activeSession.contextResetAfterId === thread[thread.length - 1]?.id
                        ? '撤销新上下文'
                        : '开启新上下文'}
                    </button>
                  </div>

                  {activeSession?.summary ? (
                    <div className="ctx-summary-box">
                      <div className="ctx-summary-head">
                        <button type="button" className="link" onClick={() => setSummaryExpanded((v) => !v)}>
                          {summaryExpanded ? '收起早期摘要 ▴' : '查看早期摘要 ▾'}
                        </button>
                        <button type="button" className="link" onClick={() => clearSessionSummary(activeSession.id)}>
                          清除摘要
                        </button>
                      </div>
                      {summaryExpanded ? <pre className="ctx-summary-text">{activeSession.summary}</pre> : null}
                    </div>
                  ) : null}

                  <div className="menu-sep" />
                  <label className="multi-src-row">
                    <input
                      type="checkbox"
                      checked={autoCompact}
                      onChange={(e) => setAutoCompact(e.target.checked)}
                    />
                    <span className="multi-src-name">长对话超预算时自动压缩</span>
                  </label>
                  <label className="multi-src-row">
                    <input
                      type="checkbox"
                      checked={enableStudyTools}
                      onChange={(e) => setEnableStudyTools(e.target.checked)}
                    />
                    <span className="multi-src-name">超长资料时允许自主翻页查阅</span>
                  </label>
                  <p className="ctx-pop-hint">
                    {modelSupportsTools
                      ? '仅在整份/多资料超出预算时自动启用只读检索与翻页。'
                      : '当前模型未启用工具调用能力，超长资料将仅使用本地智能召回。'}
                  </p>
                </div>
              </Popover>
            </div>
            {streaming ? (
              <button type="button" className="btn btn-small" onClick={stopAnswer}>
                停止生成
              </button>
            ) : (
              <button type="button" className="btn btn-primary btn-small" disabled={!input.trim() || !activeFile} onClick={send}>
                发送
              </button>
            )}
          </div>
        </div>
      </div>
      {/* >>> integration:note-capture-editing */}
      <CaptureDraftPanel />
      {/* <<< integration:note-capture-editing */}
    </section>
  )
}

function Message ({ message }: { message: ChatMessage }) {
  const files = useStore((s) => s.files)
  const openFile = useStore((s) => s.openFile)
  const setPage = useStore((s) => s.setPage)
  const focusOn = useStore((s) => s.focusOn)
  const setReaderPanel = useStore((s) => s.setReaderPanel)
  // >>> integration:note-capture-editing
  const [selectedText, setSelectedText] = useState('')
  const [traceOpen, setTraceOpen] = useState(false)
  const [webSourcesOpen, setWebSourcesOpen] = useState(false)
  // <<< integration:note-capture-editing
  const notify = useStore((s) => s.notify)
  // >>> integration:unified-content-index
  const messageFocus = useStore((s) => s.messageFocus)
  const rootRef = useRef<HTMLDivElement>(null)
  const focused = messageFocus?.messageId === message.id
  useEffect(() => {
    if (!focused) return
    rootRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [focused, messageFocus?.nonce])
  // <<< integration:unified-content-index

  const isUser = message.role === 'user'
  const citations = message.citations ?? []
  const docRegistry = message.docRegistry ?? []
  const toolTrace = message.toolTrace ?? []
  const webSources = message.webSources ?? []
  const inlineRefs = Array.from(message.content.matchAll(/\[\[\s*(?:([dD]\d+)\s*[:：]\s*)?p\s*(\d+)\s*\]\]/gi)).map((match) => ({
    docKey: match[1]?.toUpperCase(),
    page: Number(match[2])
  }))
  const unverified = inlineRefs.filter(({ docKey, page }) => !citations.some((citation) => (
    citation.verified &&
    citation.page === page &&
    (!docKey || citation.docKey?.toUpperCase() === docKey)
  ))).length

  const openCitation = async (page: number, fileIdHint?: string | null, docKeyHint?: string | null) => {
    const normalizedKey = docKeyHint?.toUpperCase()
    const citation = normalizedKey
      ? citations.find((item) => item.page === page && (item.docKey?.toUpperCase() === normalizedKey || (fileIdHint && item.fileId === fileIdHint)))
      : citations.find((item) => item.page === page && (!fileIdHint || item.fileId === fileIdHint)) ??
        citations.find((item) => item.page === page)
    const registryFileId = normalizedKey
      ? docRegistry.find((d) => d.docKey.toUpperCase() === normalizedKey)?.fileId
      : undefined
    const targetFileId = fileIdHint || citation?.fileId || registryFileId || message.fileId
    if (!targetFileId) return
    const file = files.find((item) => item.id === targetFileId)
    if (!file) {
      notify('来源资料已不在资料库中', 'error')
      return
    }
    if (!citation?.verified) notify(`第 ${page} 页没有可核实的原文摘录`)
    await openFile(file.id)
    setPage(file.id, page)
    setReaderPanel('doc')
    focusOn(file.id, page, citation?.quote ?? '')
  }

  const onClick = (event: ReactMouseEvent<HTMLDivElement>) => {
    const chip = (event.target as HTMLElement).closest('button.cite')
    if (chip) {
      void openCitation(
        Number(chip.getAttribute('data-page')),
        chip.getAttribute('data-file-id'),
        chip.getAttribute('data-doc')
      )
    }
  }

  // >>> integration:note-capture-editing
  // Selecting part of an answer only prepares a draft; nothing is written yet.
  const onBodyMouseUp = () => {
    const text = window.getSelection()?.toString().trim() ?? ''
    setSelectedText(text)
  }

  const startDraft = async (raw: string) => {
    const text = stripCiteLines(raw).trim()
    if (!text) {
      notify('先选择回答中的一段内容', 'error')
      return
    }
    const state = useStore.getState()
    const targetId = captureTargetNoteId(state.notes, state.workspace.activeNoteId, useNoteUi.getState().lastTargetNoteId)
    if (!targetId) {
      notify('先新建一份笔记', 'error')
      return
    }
    const conversation = await state.ensureResource({ kind: 'conversation', sourceId: message.sessionId, title: 'AI 学习会话' })
    const candidates: NoteSourceCandidate[] = [{
      resourceId: conversation.id,
      selector: { type: 'message', messageId: message.id, quote: { exact: stripCiteMarkers(text) } },
      relation: 'derived_from',
      selected: true
    }]
    const fallbackFile = state.files.find((item) => item.id === message.fileId)
    const docKeyToResourceId: Record<string, string | undefined> = {}
    const registryByFile = new Map(docRegistry.map((entry) => [entry.fileId, entry.docKey]))
    for (const citation of citations.filter((item) => item.verified)) {
      const targetFile = (citation.fileId ? state.files.find((item) => item.id === citation.fileId) : undefined) ?? fallbackFile
      if (!targetFile) continue
      const resource = await state.ensureResource({ kind: 'document', sourceId: targetFile.id, title: targetFile.name })
      const key = citation.docKey?.toUpperCase() ?? registryByFile.get(targetFile.id)?.toUpperCase()
      if (key) docKeyToResourceId[key] = resource.id
      candidates.push({
        resourceId: resource.id,
        selector: { type: 'document-text', page: citation.page, quote: { exact: citation.quote } },
        relation: 'derived_from',
        selected: true
      })
    }
    useNoteUi.getState().openDraft({
      id: uid(),
      targetNoteId: targetId,
      content: text,
      placement: capturePlacement(state.notePositions[targetId], state.noteBlocks[targetId] ?? []),
      sourceCandidates: candidates,
      docKeyToResourceId: Object.keys(docKeyToResourceId).length > 0 ? docKeyToResourceId : undefined,
      createdAt: Date.now()
    })
  }
  // <<< integration:note-capture-editing

  return (
    // >>> integration:unified-content-index
    <div ref={rootRef} className={`msg msg-${message.role}${focused ? ' is-focused' : ''}`}>
      <div className="msg-head">
        {isUser ? null : <span className="msg-who">{`${message.providerName ?? 'AI'}${message.model ? ` · ${message.model}` : ''}`}</span>}
        {message.contextLabel ? <span className="msg-context">{message.contextLabel}</span> : null}
      </div>
      {!isUser && toolTrace.length > 0 ? (
        <div className="tool-trace">
          <button
            type="button"
            className="tool-trace-toggle"
            onClick={() => setTraceOpen((v) => !v)}
          >
            <span>
              {toolTrace.some((t) => t.status === 'running')
                ? `正在查阅资料：${toolTrace[toolTrace.length - 1]?.label}`
                : `已自主查阅 ${toolTrace.length} 处资料`}
            </span>
            <span aria-hidden="true">{traceOpen ? '▴' : '▾'}</span>
          </button>
          {traceOpen ? (
            <ul className="tool-trace-list">
              {toolTrace.map((item, idx) => (
                <li key={`${item.tool}-${idx}`} className={`is-${item.status}`}>
                  <span>{item.label}</span>
                  {item.summary ? <span className="tool-trace-summary">{item.summary}</span> : null}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
      {message.content ? (
        <div
          className="msg-body"
          onClick={onClick}
          // >>> integration:note-capture-editing
          onMouseUp={onBodyMouseUp}
          // <<< integration:note-capture-editing
          dangerouslySetInnerHTML={{ __html: renderAnswer(message.content, citations, docRegistry) }}
        />
      ) : message.status === 'streaming' ? (
        <div className="msg-body msg-thinking">
          {toolTrace.some((t) => t.status === 'running')
            ? (() => {
                const running = toolTrace[toolTrace.length - 1]
                if (running?.tool === 'web_search') return '正在联网搜索参考资料…'
                if (running?.tool === 'read_webpage') return '正在阅读网页正文…'
                return '正在翻阅相关页面…'
              })()
            : '正在阅读资料…'}
        </div>
      ) : null}
      {!isUser && webSources.length > 0 ? (
        <div className="web-sources">
          <button
            type="button"
            className="web-sources-toggle"
            onClick={() => setWebSourcesOpen((v) => !v)}
          >
            <span>参考网页（{webSources.length}）</span>
            <span aria-hidden="true">{webSourcesOpen ? '▴' : '▾'}</span>
          </button>
          {webSourcesOpen ? (
            <ul className="web-sources-list">
              {webSources.map((src) => (
                <li key={src.url}>
                  <a href={src.url} target="_blank" rel="noopener noreferrer" title={src.url}>
                    <span className="web-source-title">{src.title}</span>
                    {src.siteName ? <span className="web-source-host">{src.siteName}</span> : null}
                  </a>
                  {src.snippet ? <p className="web-source-snippet">{src.snippet}</p> : null}
                </li>
              ))}
            </ul>
          ) : (
            <div className="web-source-chips">
              {webSources.slice(0, 4).map((src) => (
                <a
                  key={src.url}
                  href={src.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="web-source-chip"
                  title={src.title}
                >
                  {src.siteName || src.title} ↗
                </a>
              ))}
              {webSources.length > 4 ? (
                <button type="button" className="web-source-more" onClick={() => setWebSourcesOpen(true)}>
                  +{webSources.length - 4}
                </button>
              ) : null}
            </div>
          )}
        </div>
      ) : null}
      {message.status === 'error' ? <p className="msg-error">{message.error}</p> : null}
      {message.status === 'stopped' ? <p className="msg-note">已停止生成</p> : null}
      {!isUser && message.status === 'done' ? (
        <div className="msg-foot">
          {/* >>> integration:note-capture-editing */}
          <button type="button" className="link" onClick={() => void startDraft(selectedText || message.content)}>
            {selectedText ? '整理选中片段到笔记' : '整理到笔记'}
          </button>
          <button
            type="button"
            className="link"
            onClick={() => {
              const state = useStore.getState()
              const session = state.sessions.find((item) => item.id === message.sessionId)
              const noteId = state.createNote(
                session?.title ?? '会话笔记',
                session?.courseId ?? null,
                { sessionId: message.sessionId, fileId: message.fileId, page: message.page }
              )
              useNoteUi.getState().setTargetNote(noteId)
              state.insertAnswerToNote(message.id)
            }}
          >
            存为新笔记
          </button>
          {selectedText ? (
            <button type="button" className="link" onClick={() => setSelectedText('')}>
              取消选择
            </button>
          ) : null}
          {/* <<< integration:note-capture-editing */}
          <button
            type="button"
            className="link"
            onClick={() => {
              void navigator.clipboard.writeText(stripCiteMarkers(message.content))
              notify('已复制回答')
            }}
          >
            复制
          </button>
          {unverified > 0 ? <span className="msg-warn">{unverified} 处引用未能核实</span> : null}
        </div>
      ) : null}
      {!isUser && message.status === 'done' ? <MessageBacklinks messageId={message.id} /> : null}
    </div>
    // <<< integration:unified-content-index
  )
}

function MessageBacklinks ({ messageId }: { messageId: string }) {
  const files = useStore((s) => s.files)
  const sessions = useStore((s) => s.sessions)
  const messages = useStore((s) => s.messages)
  const notes = useStore((s) => s.notes)
  const annotations = useStore((s) => s.annotations)
  const resources = useStore((s) => s.resources)
  const anchors = useStore((s) => s.anchors)
  const links = useStore((s) => s.links)
  const selectNote = useStore((s) => s.selectNote)

  const linked = notesLinkedToMessage(messageId, { files, sessions, messages, notes, annotations, resources, anchors, links })
  if (linked.length === 0) return null

  return (
    <div className="msg-note-links">
      {linked.map((item) => (
        <button
          key={item.linkId}
          type="button"
          className="msg-note-chip"
          title="点击定位到关联笔记段落"
          onClick={() => {
            selectNote(item.noteId)
            useNoteUi.getState().requestFocus(item.noteId, item.blockId ? 'block' : 'end', item.blockId)
          }}
        >
          已收入《{item.title}》↗
        </button>
      ))}
    </div>
  )
}
