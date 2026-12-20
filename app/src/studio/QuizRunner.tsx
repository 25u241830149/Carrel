// Interactive Quiz Runner supporting:
// - Choice questions (instant check + explanation)
// - Concept explanation questions (subjective answer + AI/demo rubric grading)
// - Concrete scenario questions (scenario box + subjective answer + AI/demo grading)
// Includes source backlink jump, AI follow-up, and one-click save to course note.

import { useRef, useState } from 'react'
import { useStore } from '../store'
import { answerText, answered, choose, confidenceLabels, historyOf, retry, reviewReason, submitExam } from './review'
import type { Confidence } from './types'
import type { QuizQuestion, QuizQuestionType, QuizSet, StudySourceRef } from './types'

const TYPE_LABEL: Record<QuizQuestionType, string> = {
  choice: '选择题',
  concept: '概念阐释',
  scenario: '情景主观题'
}

export function QuizRunner ({
  quiz,
  gradingId,
  generating,
  onSimilar,
  onSubmitSubjective,
  onOpenSource,
  onAskQuestion,
  onSaveToNote
}: {
  quiz: QuizSet
  gradingId: string | null
  generating: boolean
  onSimilar: (q: QuizQuestion) => void
  onSubmitSubjective: (q: QuizQuestion, local: boolean) => void
  onOpenSource: (source: StudySourceRef) => void
  onAskQuestion: (question: QuizQuestion) => void
  onSaveToNote: (question: QuizQuestion) => void
}) {
  const saveQuiz = useStore(s => s.saveQuiz)
  const update = useStore(s => s.updateQuizQuestion)
  const list = useRef<HTMLDivElement>(null)
  const [confirm, setConfirm] = useState(false)
  const [lastSubmitted, setLastSubmitted] = useState<string | null>(null)
  const exam = quiz.exam === 'active'
  const submitted = quiz.exam === 'submitted'
  const filter = quiz.filter ?? 'all'
  const total = quiz.questions.length
  const count = quiz.questions.filter(q => answered(q, exam)).length
  const review = quiz.questions.filter(q => reviewReason(q) || (submitted && !answered(q)))
  const correct = quiz.questions.filter(q => q.type === 'choice' && q.userChoice === q.answerIndex).length
  const visible = quiz.questions.filter(q => filter === 'all' || q.id === lastSubmitted ||
    (filter === 'todo' ? !answered(q, exam) : review.includes(q)))
  const setFilter = (filter: QuizSet['filter']) => {
    setLastSubmitted(null)
    saveQuiz({ ...quiz, filter })
    list.current?.scrollTo(0, 0)
  }
  const finish = () => {
    saveQuiz(submitExam(quiz))
    setConfirm(false)
    list.current?.scrollTo(0, 0)
  }
  const mode = (exam?: QuizSet['exam']) => {
    setLastSubmitted(null)
    setConfirm(false)
    saveQuiz({ ...quiz, exam, filter: 'all', updatedAt: Date.now() })
    list.current?.scrollTo(0, 0)
  }
  const leaveExam = () => {
    if (quiz.questions.some(q => q.examDraft) &&
        !window.confirm('放弃本次考试草稿并返回练习？如需保留考试进度，可以直接关闭学习工坊。')) return
    setConfirm(false)
    saveQuiz({ ...quiz, exam: undefined, filter: 'all', updatedAt: Date.now(),
      questions: quiz.questions.map(q => ({ ...q, examDraft: undefined })) })
  }
  const redo = (q: QuizQuestion) => {
    saveQuiz({ ...quiz, exam: undefined, filter: 'all', updatedAt: Date.now(),
      questions: quiz.questions.map(item => item.id === q.id ? retry(item) : item) })
    requestAnimationFrame(() => document.getElementById('quiz-' + q.id)?.scrollIntoView({ block: 'center' }))
  }

  return (
    <div className="quiz-wrap">
      <div className="quiz-head">
        <div className="quiz-head-left">
          <h4>{quiz.title}</h4>
          {quiz.isDemo ? <span className="studio-demo-pill">HCI 本地演示</span> : null}
        </div>
        <div className="quiz-head-right">
          <span className="quiz-stat">已答 {count}/{total}</span>
          <div className="seg seg-small">
            <button type="button" aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>
              全部 ({total})
            </button>
            {!exam && <button type="button" aria-pressed={filter === 'todo'} onClick={() => setFilter('todo')}>
              未答 ({total - count})
            </button>}
            {!exam && <button type="button" aria-pressed={filter === 'review'} onClick={() => setFilter('review')}>
              待巩固 ({review.length})
            </button>}
          </div>
        </div>
      </div>

      <div className="quiz-mode">
        <strong>{exam ? '考试模式' : submitted ? '已交卷' : '练习模式'}</strong>
        <span>{exam
          ? confirm ? '还有 ' + (total - count) + ' 道未答，交卷后显示解析。' : '交卷前可修改答案，草稿自动保存。'
          : submitted
            ? '选择题答对 ' + correct + ' / ' + quiz.questions.filter(q => q.type === 'choice').length + ' · 主观题请逐题选择批改方式'
            : '选择后立即反馈，重做保留历史。'}</span>
        <div className="quiz-mode-actions">
          {exam ? <>
            <button type="button" className="link" onClick={() => confirm ? setConfirm(false) : leaveExam()}>
              {confirm ? '继续答题' : '退出考试'}
            </button>
            <button type="button" className="btn btn-primary btn-small" disabled={!count}
              onClick={() => !confirm && count < total ? setConfirm(true) : finish()}>{confirm ? '确认交卷' : '交卷'}</button>
          </> : <>
            {submitted && <button type="button" className="link" onClick={() => mode()}>返回练习</button>}
            <button type="button" className="btn btn-small" disabled={!!gradingId} onClick={() => mode('active')}>
              考试模式
            </button>
          </>}
        </div>
      </div>
      <div className="quiz-list" ref={list}>
        {visible.length === 0 ? (
          <p className="studio-empty-note">当前筛选下没有题目。</p>
        ) : (
          visible.map(q => {
            const idx = quiz.questions.indexOf(q)
            const draft = exam ? q.examDraft?.answer ?? '' : q.userAnswer ?? (submitted ? '' : q.draft ?? '')
            const confidence = exam ? q.examDraft?.confidence : q.confidence
            const choice = exam ? q.examDraft?.choice : q.userChoice
            const locked = !exam && (submitted || answered(q))
            const reason = submitted && !answered(q) ? '本次未答' : reviewReason(q)
            const attempts = historyOf(q)
            const isGrading = gradingId === q.id
            const choiceAnswered = !exam && q.type === 'choice' && q.userChoice !== undefined

            return (
              <article key={q.id} id={'quiz-' + q.id} className="quiz-card">
                <div className="quiz-card-top">
                  <span className={`quiz-type-badge is-${q.type}`}>
                    {idx + 1}. {TYPE_LABEL[q.type]}
                  </span>
                  {!exam && reason ? (
                    <span className="quiz-verdict is-mid">{q.grading ? q.grading.score + ' 分 · ' : ''}{reason}</span>
                  ) : choiceAnswered ? (
                    <span className="quiz-verdict is-ok">回答正确</span>
                  ) : !exam && q.grading ? (
                    <span className="quiz-verdict is-ok">{q.grading.score} 分 · 本次达标</span>
                  ) : null}
                </div>

                {q.scenario ? (
                  <div className="quiz-scenario">
                    <div className="quiz-scenario-label">情景背景</div>
                    <p>{q.scenario}</p>
                  </div>
                ) : null}

                <p className="quiz-prompt">{q.prompt}</p>
                {!locked && <div className="quiz-confidence" role="group" aria-label="作答信心">
                  <span>把握程度（可选）</span>
                  {(Object.keys(confidenceLabels) as Confidence[]).map(level => (
                    <button key={level} type="button" aria-pressed={level === confidence} onClick={() => {
                      const next = confidence === level ? undefined : level
                      update(quiz.id, q.id, exam ? { examDraft: { ...q.examDraft, confidence: next } } : { confidence: next })
                    }}>{confidenceLabels[level]}</button>
                  ))}
                </div>}

                {q.type === 'choice' && q.options ? (
                  <div className="quiz-options">
                    {q.options.map((opt, optIdx) => {
                      const picked = choice === optIdx
                      const isRight = locked && optIdx === q.answerIndex
                      const isWrong = choiceAnswered && picked && optIdx !== q.answerIndex
                      return (
                        <button
                          key={optIdx}
                          type="button"
                          className={`quiz-opt${picked ? ' is-picked' : ''}${isRight ? ' is-right' : ''}${isWrong ? ' is-wrong' : ''}`}
                          aria-pressed={picked}
                          disabled={locked}
                          onClick={() => {
                            if (!exam) setLastSubmitted(q.id)
                            update(quiz.id, q.id, exam
                              ? { examDraft: { ...q.examDraft, choice: optIdx } } : choose(q, optIdx))
                          }}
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
                      readOnly={locked}
                      aria-label={'第 ' + (idx + 1) + ' 题作答'}
                      placeholder={q.type === 'scenario' ? '结合情景约束与课程原理，写出你的分析与设计方案…' : '用自己的话阐释这个概念及其核心机制…'}
                      onChange={e => update(quiz.id, q.id, exam
                        ? { examDraft: { ...q.examDraft, answer: e.target.value } } : { draft: e.target.value })}
                    />
                    {!exam && !q.grading && (!submitted || q.userAnswer) && <>
                      {q.gradingError && <p role="alert" className="quiz-failure">批改未完成，已保留作答。{q.gradingError}</p>}
                      <div className="quiz-sub-actions">
                        <span className="hint">{q.userAnswer ? '已提交' : draft ? '草稿已保留' : ''}</span>
                        <button type="button" className="link" disabled={!!gradingId || !draft.trim() || !q.keyPoints.length}
                          onClick={() => { setLastSubmitted(q.id); onSubmitSubjective(q, true) }}>本地要点比对</button>
                        <button type="button" className="btn btn-primary btn-small" disabled={!!gradingId || !draft.trim()}
                          onClick={() => { setLastSubmitted(q.id); onSubmitSubjective(q, false) }}>
                          {isGrading ? '批改中…' : q.gradingError ? '重试 AI 批改' : q.userAnswer ? 'AI 批改' : '提交并由 AI 批改'}
                        </button>
                      </div>
                    </>}
                  </div>
                )}

                {locked && !isGrading ? (
                  <div className="quiz-feedback">
                    {q.grading ? (
                      <>
                        <p className="quiz-fb-summary">
                          <b>{q.grading.method === 'online' ? 'AI 批改' : q.grading.method === 'local' ? '本地要点比对' : '历史批改'}</b>
                          {' · '}{q.grading.feedback}
                        </p>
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

                    {q.options && <div>正确选项 {String.fromCharCode(65 + (q.answerIndex ?? 0))}</div>}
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
                          ↗ {q.source.title}
                          {q.source.page ? ` · 第 ${q.source.page} 页` : ''}
                        </button>
                      ) : !quiz.isDemo ? <span className="hint">来源未核实</span> : null}
                      <span className="tool-spacer" />
                      <button type="button" className="link" onClick={() => redo(q)}>重做</button>
                      <button type="button" className="link" disabled={generating}
                        title="将原题、参考解析和关联原文摘录发送给当前模型，另存为专项练习"
                        onClick={() => onSimilar(q)}>生成类似题</button>
                      <button type="button" className="link" data-nav-jump onClick={() => onAskQuestion(q)}>
                        向 AI 追问
                      </button>
                      <button type="button" className="link" onClick={() => onSaveToNote(q)}>
                        沉淀到笔记
                      </button>
                    </div>
                  </div>
                ) : null}
                {!exam && attempts.length > 0 && <details className="quiz-history">
                  <summary>作答记录 · {attempts.length} 次</summary>
                  {attempts.map((entry, i) => <div key={i}>
                    <span>第 {i + 1} 次 · {entry.mode === 'exam' ? '考试' : '练习'}
                      {entry.at ? ' · ' + new Date(entry.at).toLocaleString('zh-CN') : ''}
                      {entry.confidence ? ' · ' + confidenceLabels[entry.confidence] : ''}
                      {entry.choice !== undefined ? entry.choice === q.answerIndex ? ' · 正确' : ' · 错误' : ''}
                      {entry.grading ? ' · ' + entry.grading.score + ' 分' : ''}
                    </span>
                    <p>{answerText(q, entry)}</p>
                    {entry.grading && <p>{entry.grading.feedback}</p>}
                  </div>)}
                </details>}
              </article>
            )
          })
        )}
      </div>
    </div>
  )
}
