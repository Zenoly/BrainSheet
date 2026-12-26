import { verify } from '#app/ai/relations'
import { RETEST_DELAY } from '#app/core/attempts'

const topics = ['symmetry','antisymmetry','transitivity']
const stages = ['initial','variant','retest']
const invalid = feedback => ({status:'invalid',correct:null,feedback})
const hasText = value => typeof value === 'string' && value.trim().length > 0

export function grade(question, optionId) {
  if (typeof question?.relation !== 'string') return invalid('题目缺少关系，请核对题库。')
  const check = verify(question.topicId,question.relation)
  if (check.kind !== 'check') return invalid(check.message)

  const { options, correctOptionId } = question
  if (!Array.isArray(options)) return invalid('题目缺少选项，请核对题库。')
  const byId = new Map()
  for (const option of options) {
    if (!hasText(option?.id) || option.id === 'skip' || byId.has(option.id)) {
      return invalid('题目选项无效，请核对题库。')
    }
    byId.set(option.id,option)
  }
  const answer = byId.get(correctOptionId)
  if (!hasText(answer?.text)) return invalid('题目缺少有效的答案，请核对题库。')

  // 题库的结论前缀仅用于交叉核验。同一结论可能配有错误理由，判分仍以选项 ID 为准。
  const conclusion = /^\s*(不?满足)/.exec(answer.text)?.[1]
  if (conclusion && (conclusion === '满足') !== check.holds) {
    return invalid('标准答案与关系校验结果冲突，请核对题库。')
  }
  if (optionId === 'skip') {
    return {status:'skip',correct:false,feedback:'已记录“不会”，可以对照解析再想一遍。'}
  }
  const choice = byId.get(optionId)
  if (!choice) return invalid('请选择题目中的选项或“不会”。')
  if (optionId === correctOptionId) {
    return {status:'correct',correct:true,feedback:'判断和理由都正确。'}
  }
  const feedback = hasText(choice.feedback) ? choice.feedback : '请对照解析检查判断依据。'
  return {status:'wrong',correct:false,feedback}
}

export function getHint(question, level) {
  if (question?.stage !== 'variant' || !Number.isInteger(level) || level < 1 || level > 4 ||
      !Array.isArray(question.hints)) return null
  const hint = question.hints[level-1]
  return hasText(hint) ? hint : null
}

function stageResult(question, records) {
  if (!question) return null
  const questionId = question.id
  const limit = question.stage === 'variant' ? 4 : 0
  let first = null
  let pendingHint = 0
  for (const record of records) {
    if (record?.questionId !== questionId) continue
    const {optionId,submittedAt,maxHint} = record
    if (!Number.isInteger(maxHint) || maxHint < 0 || maxHint > limit) continue
    if (submittedAt === null && optionId === null) {
      pendingHint = Math.max(pendingHint,maxHint)
      continue
    }
    if (!Number.isSafeInteger(submittedAt) || submittedAt < 0) continue
    // 恢复时记录可能乱序。已提交的快照锁定首答和当时的最高提示。
    if (first && first.submittedAt <= submittedAt) continue
    const {correct} = grade(question,optionId)
    if (correct === null) continue
    const score = correct ? 100 - 20 * maxHint : 0
    first = {questionId,optionId,submittedAt,maxHint,correct,score}
  }
  return first ?? {questionId,optionId:null,submittedAt:null,maxHint:pendingHint,correct:null,score:null}
}

function topicResult(topicId, questions, records) {
  const initial = stageResult(questions.initial,records)
  const variant = stageResult(questions.variant,records)
  const retest = stageResult(questions.retest,records)
  const results = [initial,variant,retest].filter(Boolean)
  const scores = results.map(r => r.score).filter(score => score !== null)
  return {
    topicId,
    score:scores.length ? scores.reduce((sum,n) => sum+n,0) / scores.length : null,
    maxHint:Math.max(...results.map(r => r.maxHint)),
    due:variant?.submittedAt == null ? null : variant.submittedAt + RETEST_DELAY,
    initial,variant,retest
  }
}

// 只绑定题库。每次由本轮记录重建画像，不缓存上次的选择或得分。
export function createProfileBuilder(exercises) {
  const groups = new Map()
  for (const q of exercises) {
    if (!topics.includes(q?.topicId) || !stages.includes(q.stage) || !hasText(q.id)) continue
    if (!groups.has(q.topicId)) groups.set(q.topicId,{})
    groups.get(q.topicId)[q.stage] = q
  }
  const active = topics.filter(id => groups.has(id))
  return function buildProfile(records) {
    const attempts = Array.isArray(records) ? records : []
    const rows = active.map(id => topicResult(id,groups.get(id),attempts))
    const initialComplete = rows.length === topics.length && rows.every(row => row.initial?.submittedAt != null)
    const allCorrect = initialComplete && rows.every(row => row.initial.correct)
    return {initialComplete,allCorrect,rows}
  }
}
