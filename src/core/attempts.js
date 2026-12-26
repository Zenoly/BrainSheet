// 服务端和离线版共用提交规则。只持久化事实，得分由题库与记录推导。
export const RETEST_DELAY = 24 * 60 * 60 * 1000

export class ProgressError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

export function retestAt(question, exercises, records) {
  const variant = exercises.find(q => q.topicId === question.topicId && q.stage === 'variant')
  const time = records.find(r => r.questionId === variant?.id)?.submittedAt
  return time == null ? null : time + RETEST_DELAY
}

export function initialComplete(exercises, records) {
  const initial = exercises.filter(q => q.stage === 'initial')
  return initial.length > 0 && initial.every(q =>
    records.some(r => r.questionId === q.id && r.submittedAt != null))
}

export function isAvailable(question, exercises, records, now) {
  if (question.stage === 'initial') return true
  if (question.stage === 'variant') return initialComplete(exercises,records)
  const due = retestAt(question,exercises,records)
  return due != null && now >= due
}

export function nextAttempt(exercises, records, questionId, body, now) {
  const question = exercises.find(q => q.id === questionId)
  if (!question) throw new ProgressError(404,'题目不存在')
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
      Object.keys(body).some(key => !['maxHint','optionId'].includes(key))) {
    throw new ProgressError(400,'仅接受 maxHint 和 optionId')
  }
  const { maxHint, optionId } = body
  if (!Number.isInteger(maxHint) || maxHint < 0 || maxHint > question.hints.length) {
    throw new ProgressError(400,'提示等级无效')
  }
  const submitting = Object.hasOwn(body,'optionId')
  if (submitting && optionId !== 'skip' && !question.options.some(o => o.id === optionId)) {
    throw new ProgressError(400,'选项无效')
  }
  const previous = records.find(r => r.questionId === questionId)
  if (previous?.submittedAt != null) {
    if (optionId === previous.optionId && maxHint === previous.maxHint) return previous
    throw new ProgressError(409,'本题已提交，请重新读取进度')
  }
  if (!isAvailable(question,exercises,records,now)) {
    throw new ProgressError(409,'本题暂未开放')
  }
  const level = previous?.maxHint ?? 0
  if (maxHint < level || maxHint > level + 1 || (submitting && maxHint !== level)) {
    throw new ProgressError(409,'提示等级与已保存进度不符，请重新读取进度')
  }
  if (!submitting && !maxHint) throw new ProgressError(400,'请提交选项或请求提示')
  if (!submitting && maxHint === level) return previous
  return { questionId, optionId:optionId ?? null, maxHint, submittedAt:submitting ? now : null }
}
