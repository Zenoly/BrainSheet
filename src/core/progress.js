import { nextAttempt, ProgressError } from '#app/core/attempts'

export const PROGRESS_KEY = 'brainsheet-coach-v1'
const endpoint = '/api/progress'

function validAnswer(row, question) {
  if (row.optionId === null) return row.submittedAt === null && row.maxHint > 0
  if (!Number.isSafeInteger(row.submittedAt) || row.submittedAt < 0) return false
  return typeof row.optionId === 'string' &&
    (!question || row.optionId === 'skip' || question.options.some(o => o.id === row.optionId))
}

function validateRecords(records, exercises) {
  if (!Array.isArray(records)) throw new Error('进度格式无效')
  const seen = new Set()
  for (const row of records) {
    const q = exercises.find(q => q.id === row?.questionId)
    if (typeof row?.questionId !== 'string' || seen.has(row.questionId) ||
        !Number.isInteger(row.maxHint) || row.maxHint < 0 || row.maxHint > (q?.hints.length ?? 4) ||
        !validAnswer(row,q)) {
      throw new Error('进度记录无效')
    }
    seen.add(row.questionId)
  }
  return records
}

export function createProgress(exercises, {
  protocol = location.protocol, request = globalThis.fetch, storage = () => localStorage, now = Date.now
} = {}) {
  const offline = protocol === 'file:'
  async function api(url, options) {
    const response = await request(url,options)
    const data = await response.json()
    if (!response.ok) throw new ProgressError(response.status,data.error)
    return data
  }

  function readLocal() {
    const raw = storage().getItem(PROGRESS_KEY)
    return validateRecords(raw === null ? [] : JSON.parse(raw),exercises)
  }

  async function loadProgress() {
    const records = offline ? readLocal() : validateRecords(await api(endpoint),exercises)
    // 保留旧版本记录，但不再将其传给本轮画像。
    return records.filter(row => exercises.some(q => q.id === row.questionId))
  }

  async function saveProgress({questionId, ...body}) {
    if (offline) {
      const records = readLocal()
      const saved = nextAttempt(exercises,records,questionId,body,now())
      if (!records.includes(saved)) {
        const updated = records.filter(row => row.questionId !== questionId).concat(saved)
        storage().setItem(PROGRESS_KEY,JSON.stringify(updated))
      }
      return saved
    }
    const saved = await api(endpoint + '/' + encodeURIComponent(questionId),{
      method:'PUT', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body)
    })
    validateRecords([saved],exercises)
    if (saved.questionId !== questionId || saved.maxHint !== body.maxHint ||
        saved.optionId !== (body.optionId ?? null)) throw new Error('保存结果不匹配')
    return saved
  }

  return { loadProgress, saveProgress, offline }
}
