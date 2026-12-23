// Interactive Quiz Runner supporting:
// - Choice questions (instant check + explanation)
// - Concept explanation questions (subjective answer + AI/demo rubric grading)
// - Concrete scenario questions (scenario box + subjective answer + AI/demo grading)
// Includes source backlinks, inline AI follow-up and note previews.

import { useMemo, useState } from 'react'
import DOMPurify from 'dompurify'
import { IconSource } from '../components/Icons'
import { md } from '../lib/markdown'
import type { QuizChatMessage, QuizQuestion, QuizQuestionType, QuizSet, StudySourceRef } from './types'

const TYPE_LABEL: Record<QuizQuestionType, string> = {
  choice: '选择题',
  concept: '概念阐释',
  scenario: '情景主观题'
}

function renderChatHtml (content: string): string {
  return DOMPurify.sanitize(md.render(content))
}

export function QuizRunner ({
  quiz,
  drafts,
  onDraft,
  chatInputs,
  onChatInput,
  gradingId,
  questionChats,
  chatStreaming,
  chatErrors,
  canUseAI,
  onSelectChoice,
  onSubmitSubjective,
  onOpenSource,
  onSendChat,
  onStopChat,
  onClearChat,
  onSaveToNote
}: {
  quiz: QuizSet
  drafts: Record<string, string>
  onDraft: (questionId: string, value: string) => void
  chatInputs: Record<string, string>
  onChatInput: (key: string, value: string) => void
  gradingId: string | null
  questionChats: Record<string, QuizChatMessage[]>
  chatStreaming: { key: string; text: string } | null
  chatErrors: Record<string, string>
  canUseAI: boolean
  onSelectChoice: (questionId: string, optionIndex: number) => void
  onSubmitSubjective: (questionId: string, answer: string) => void
  onOpenSource: (source: StudySourceRef) => void
  onSendChat: (question: QuizQuestion, text: string) => void
  onStopChat: () => void
  onClearChat: (questionId: string) => void
  onSaveToNote: (question: QuizQuestion, chat: QuizChatMessage[]) => void
}) {
  const [filter, setFilter] = useState<'all' | 'todo' | 'review'>('all')
  const [openChats, setOpenChats] = useState<Record<string, boolean>>({})

  const stats = useMemo(() => {
    const total = quiz.questions.length
    let answered = 0
    let mastered = 0
    let needReview = 0
    for (const q of quiz.questions) {
      if (q.type === 'choice' && q.userChoice !== undefined) {
        answered += 1
        if (q.userChoice === q.answerIndex) mastered += 1
        else needReview += 1
      } else if (q.type !== 'choice' && q.grading) {
        answered += 1
        if (q.grading.verdict === 'mastered') mastered += 1
        else needReview += 1
      }
    }
    return { total, answered, mastered, needReview }
  }, [quiz.questions])

  const visible = useMemo(() => {
    return quiz.questions.filter((q) => {
      if (filter === 'all') return true
      const isAnswered = q.type === 'choice' ? q.userChoice !== undefined : Boolean(q.grading)
      if (filter === 'todo') return !isAnswered
      const isWeak =
        q.type === 'choice'
          ? q.userChoice !== undefined && q.userChoice !== q.answerIndex
          : Boolean(q.grading && q.grading.verdict !== 'mastered')
      return isWeak
    })
  }, [quiz.questions, filter])

  return (
    <div className="quiz-wrap">
      <div className="quiz-head">
        <div className="quiz-head-left">
          <h4>{quiz.title}</h4>
          {quiz.isDemo ? <span className="studio-demo-pill">HCI 本地演示</span> : null}
        </div>
        <div className="quiz-head-right">
          <span className="quiz-stat">已答 {stats.answered}/{stats.total} · 掌握 {stats.mastered}</span>
          <div className="seg seg-small" role="tablist">
            <button type="button" aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>
              全部 ({stats.total})
            </button>
            <button type="button" aria-pressed={filter === 'todo'} onClick={() => setFilter('todo')}>
              未答 ({stats.total - stats.answered})
            </button>
            <button type="button" aria-pressed={filter === 'review'} onClick={() => setFilter('review')}>
              待巩固 ({stats.needReview})
            </button>
          </div>
        </div>
      </div>

      <div className="quiz-list">
        {visible.length === 0 ? (
          <p className="studio-empty-note">当前筛选下没有题目。</p>
        ) : (
          visible.map((q, idx) => {
            const draft = drafts[q.id] ?? q.userAnswer ?? ''
            const isGrading = gradingId === q.id
            const choiceAnswered = q.type === 'choice' && q.userChoice !== undefined
            const choiceCorrect = choiceAnswered && q.userChoice === q.answerIndex
            const chatKey = `${quiz.id}:${q.id}`
            const chatHistory = questionChats[chatKey] ?? []
            const chatOpen = Boolean(openChats[q.id])
            const isChatStreaming = chatStreaming?.key === chatKey
            const chatError = chatErrors[chatKey]
            const chatInput = chatInputs[chatKey] ?? ''
            const canSend = canUseAI && !chatStreaming && Boolean(chatInput.trim())
            const sendChat = () => {
              if (canSend) onSendChat(q, chatInput.trim())
            }

            return (
              <article key={q.id} className="quiz-card">
                <div className="quiz-card-top">
                  <span className={`quiz-type-badge is-${q.type}`}>
                    {idx + 1}. {TYPE_LABEL[q.type]}
                  </span>
                  {choiceAnswered ? (
                    <span className={`quiz-verdict ${choiceCorrect ? 'is-ok' : 'is-bad'}`}>
                      {choiceCorrect ? '回答正确' : '待巩固'}
                    </span>
                  ) : q.grading ? (
                    <span className={`quiz-verdict is-${q.grading.verdict === 'mastered' ? 'ok' : q.grading.verdict === 'partial' ? 'mid' : 'bad'}`}>
                      {q.grading.score} 分 · {q.grading.verdict === 'mastered' ? '已掌握' : q.grading.verdict === 'partial' ? '部分掌握' : '待巩固'}
                    </span>
                  ) : null}
                </div>

                {q.scenario ? (
                  <div className="quiz-scenario">
                    <div className="quiz-scenario-label">情景背景</div>
                    <p>{q.scenario}</p>
                  </div>
                ) : null}

                <p className="quiz-prompt">{q.prompt}</p>

                {q.type === 'choice' && q.options ? (
                  <div className="quiz-options">
                    {q.options.map((opt, optIdx) => {
                      const picked = q.userChoice === optIdx
                      const isRight = choiceAnswered && optIdx === q.answerIndex
                      const isWrong = choiceAnswered && picked && optIdx !== q.answerIndex
                      return (
                        <button
                          key={optIdx}
                          type="button"
                          className={`quiz-opt${picked ? ' is-picked' : ''}${isRight ? ' is-right' : ''}${isWrong ? ' is-wrong' : ''}`}
                          onClick={() => onSelectChoice(q.id, optIdx)}
                        >
                          <span className="quiz-opt-key">{String.fromCharCode(65 + optIdx)}</span>
                          <span className="quiz-opt-text">{opt}</span>
                        </button>
                      )
                    })}
                  </div>
                ) : (
                  <div className="quiz-subjective">
                    <textarea
                      rows={q.type === 'scenario' ? 4 : 3}
                      value={draft}
                      placeholder={q.type === 'scenario' ? '结合情景约束与课程原理，写出你的分析与设计方案…' : '用自己的话阐释这个概念及其核心机制…'}
                      onChange={(e) => onDraft(q.id, e.target.value)}
                    />
                    <div className="quiz-sub-actions">
                      <button
                        type="button"
                        className="btn btn-primary btn-small"
                        disabled={isGrading || !draft.trim()}
                        onClick={() => onSubmitSubjective(q.id, draft)}
                      >
                        {isGrading ? 'AI 批改中…' : q.grading ? '重新提交批改' : '提交作答并批改'}
                      </button>
                    </div>
                  </div>
                )}

                {choiceAnswered || q.grading ? (
                  <div className="quiz-feedback">
                    {q.grading ? (
                      <>
                        <p className="quiz-fb-summary">{q.grading.feedback}</p>
                        {q.grading.matchedPoints.length > 0 ? (
                          <div className="quiz-points is-ok">
                            <strong>已答出要点：</strong>
                            {q.grading.matchedPoints.join('；')}
                          </div>
                        ) : null}
                        {q.grading.missedPoints.length > 0 ? (
                          <div className="quiz-points is-miss">
                            <strong>可补充要点：</strong>
                            {q.grading.missedPoints.join('；')}
                          </div>
                        ) : null}
                      </>
                    ) : null}

                    <div className="quiz-ref-answer">
                      <strong>参考解析：</strong>
                      <span>{q.referenceAnswer}</span>
                    </div>

                    <div className="quiz-card-foot">
                      {q.source ? (
                        <button
                          type="button"
                          className="studio-source-chip"
                          onClick={() => onOpenSource(q.source!)}
                        >
                          <IconSource size={12} />
                          <span>{q.source.title}{q.source.page ? ` · 第 ${q.source.page} 页` : ''}</span>
                        </button>
                      ) : !quiz.isDemo ? <span className="hint">来源未核实</span> : null}
                      <span className="tool-spacer" />
                      <button
                        type="button"
                        className="link"
                        aria-expanded={chatOpen}
                        onClick={() => setOpenChats((prev) => ({ ...prev, [q.id]: !prev[q.id] }))}
                      >
                        {chatOpen ? '收起追问' : chatHistory.length > 0 ? `向 AI 追问（${chatHistory.length}）` : '向 AI 追问'}
                      </button>
                      <button type="button" className="link" onClick={() => onSaveToNote(q, chatHistory)}>
                        沉淀到笔记
                      </button>
                    </div>

                    {chatOpen ? (
                      <div className="quiz-chat">
                        <div className="quiz-chat-head">
                          <span>题下追问</span>
                          <div className="quiz-chat-head-actions">
                            {chatHistory.length > 0 ? (
                              <button type="button" className="link" disabled={isChatStreaming} onClick={() => onClearChat(q.id)}>
                                清空
                              </button>
                            ) : null}
                            <button type="button" className="link" onClick={() => setOpenChats((prev) => ({ ...prev, [q.id]: false }))}>
                              收起
                            </button>
                          </div>
                        </div>

                        {!canUseAI ? (
                          <p className="quiz-chat-notice">当前未配置可用模型服务，请先在「模型服务」配置。</p>
                        ) : null}

                        {chatHistory.length > 0 || isChatStreaming ? (
                          <div className="quiz-chat-list">
                            {chatHistory.map((msg, msgIdx) => (
                              <div key={msgIdx} className={`quiz-chat-msg is-${msg.role}`}>
                                {msg.role === 'assistant' ? (
                                  <div
                                    className="quiz-chat-body"
                                    dangerouslySetInnerHTML={{ __html: renderChatHtml(msg.content) }}
                                  />
                                ) : (
                                  <div className="quiz-chat-body">{msg.content}</div>
                                )}
                              </div>
                            ))}
                            {isChatStreaming ? (
                              <div className="quiz-chat-msg is-assistant">
                                <div
                                  className="quiz-chat-body"
                                  dangerouslySetInnerHTML={{
                                    __html: renderChatHtml(chatStreaming.text || '正在思考…')
                                  }}
                                />
                              </div>
                            ) : null}
                          </div>
                        ) : null}

                        {chatError ? <p className="quiz-chat-error" role="alert">{chatError}</p> : null}

                        <div className="quiz-chat-composer">
                          <textarea
                            rows={1}
                            value={chatInput}
                            disabled={!canUseAI}
                            placeholder="追问这道题的考点、易错点或相关概念…"
                            aria-label="题下追问"
                            onChange={(e) => onChatInput(chatKey, e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                                e.preventDefault()
                                sendChat()
                              }
                            }}
                          />
                          {isChatStreaming ? (
                            <button type="button" className="btn btn-small" onClick={onStopChat}>
                              停止
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="btn btn-primary btn-small"
                              disabled={!canSend}
                              onClick={sendChat}
                            >
                              {chatStreaming ? '等待回复' : '发送'}
                            </button>
                          )}
                        </div>
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </article>
            )
          })
        )}
      </div>
    </div>
  )
}
