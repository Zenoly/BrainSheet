export const EXAM_STORAGE_KEY = 'brainsheet-mock-exams-v1'
export const EXAM_SKILL_ID = 'tdxl-discrete-math-question-writer'
export const EXAM_STATUS_LABELS = {
  composing: '编题中',
  failed: '编题失败',
  ready: '待开始',
  in_progress: '进行中',
  submitted: '已完成'
}
export const EXAM_TYPE_LABELS = {
  single: '单选',
  multiple: '多选',
  integers: '整数填空',
  short: '简答/填空',
  written: '解答/证明'
}
export const EXAM_GRADE_LABELS = {
  correct: '正确',
  wrong: '有误',
  invalid: '格式无效',
  unanswered: '未作答',
  pending: '待自评',
  self: '已自评'
}
const MAX_TEXT_FIELD = 12000

function pad2(value) {
  return String(value).padStart(2, '0')
}

function cleanText(value, limit = MAX_TEXT_FIELD) {
  return typeof value === 'string' ? value.trim().slice(0, limit) : ''
}

export function examDateName(now = Date.now()) {
  const date = new Date(now)
  return date.getFullYear() + '-' + pad2(date.getMonth() + 1) + '-' + pad2(date.getDate())
}

// 试卷按“创建日期-当天序号”区分；序号只看同一天已有试卷，不依赖数组位置。
export function nextExamName(records, now = Date.now()) {
  const date = examDateName(now)
  let max = 0
  for (const record of Array.isArray(records) ? records : []) {
    const name = String(record?.name || '')
    const match = name.match(new RegExp('^' + date + '-(\\d+)$'))
    if (match) max = Math.max(max, Number(match[1]))
  }
  return date + '-' + pad2(max + 1)
}

export function createExamRecord(records, now = Date.now()) {
  const name = nextExamName(records, now)
  return {
    id: name,
    name,
    createdAt: now,
    updatedAt: now,
    status: 'composing',
    paper: null,
    answerIndex: null,
    process: {
      startedAt: now,
      finishedAt: null,
      cancelled: false,
      stage: '',
      error: '',
      events: [],
      partial: '',
      raw: ''
    },
    answers: {},
    lastQuestionId: null,
    declinedAt: null,
    startedAt: null,
    lastExitedAt: null,
    submittedAt: null,
    result: null,
    exits: []
  }
}

export function loadExams(getStorage = () => globalThis.localStorage) {
  try {
    const raw = JSON.parse(getStorage()?.getItem(EXAM_STORAGE_KEY) ?? '[]')
    if (!Array.isArray(raw)) return []
    return raw.filter(record => record && typeof record === 'object' &&
      typeof record.id === 'string' && typeof record.name === 'string')
      .map(record => ({
        ...record,
        answers: record.answers && typeof record.answers === 'object' ? record.answers : {},
        exits: Array.isArray(record.exits) ? record.exits : [],
        process: record.process && typeof record.process === 'object'
          ? {
              startedAt: record.process.startedAt ?? record.createdAt ?? 0,
              finishedAt: record.process.finishedAt ?? null,
              cancelled: record.process.cancelled === true,
              stage: String(record.process.stage || ''),
              error: String(record.process.error || ''),
              events: Array.isArray(record.process.events) ? record.process.events : [],
              partial: String(record.process.partial || ''),
              raw: String(record.process.raw || '')
            }
          : { startedAt: 0, finishedAt: null, cancelled: false, stage: '', error: '', events: [], partial: '', raw: '' }
      }))
      .sort((a, b) => (a.createdAt - b.createdAt) || a.name.localeCompare(b.name))
  } catch {
    return []
  }
}

export function persistExams(records, getStorage = () => globalThis.localStorage) {
  try {
    const sorted = [...(Array.isArray(records) ? records : [])]
      .sort((a, b) => (a.createdAt - b.createdAt) || a.name.localeCompare(b.name))
    getStorage().setItem(EXAM_STORAGE_KEY, JSON.stringify(sorted))
    return true
  } catch {
    return false
  }
}

export function findExam(records, id) {
  return (Array.isArray(records) ? records : []).find(record => record.id === id) || null
}

export function examStatusLabel(record) {
  if (!record) return ''
  if (record.status === 'ready' && record.declinedAt && !record.startedAt) return '已暂缓开始'
  if (record.status === 'failed' && record.process?.cancelled) return '已取消编题'
  return EXAM_STATUS_LABELS[record.status] || record.status || ''
}

export function isExamAnswerGiven(input) {
  return typeof input === 'string' && input.trim().length > 0
}

export function examStats(record) {
  const questions = Array.isArray(record?.paper?.questions) ? record.paper.questions : []
  const answered = questions.filter(question =>
    isExamAnswerGiven(record?.answers?.[question.id]?.input)).length
  const totalScore = record?.paper?.totalScore ?? questions.reduce((sum, q) => sum + q.score, 0)
  return {
    total: questions.length,
    answered,
    unanswered: questions.length - answered,
    totalScore
  }
}

function stripFences(text) {
  const blocks = []
  const pattern = /```(?:json|JSON)?\s*([\s\S]*?)```/g
  let match
  while ((match = pattern.exec(text))) blocks.push(match[1].trim())
  return blocks
}

function findBalancedObjects(text) {
  const objects = []
  for (let start = 0; start < text.length; start++) {
    if (text[start] !== '{') continue
    let depth = 0
    let inString = false
    let escaped = false
    for (let index = start; index < text.length; index++) {
      const char = text[index]
      if (inString) {
        if (escaped) escaped = false
        else if (char === '\\') escaped = true
        else if (char === '"') inString = false
        continue
      }
      if (char === '"') inString = true
      else if (char === '{') depth++
      else if (char === '}') {
        depth--
        if (depth === 0) {
          objects.push(text.slice(start, index + 1))
          start = index
          break
        }
      }
    }
  }
  return objects
}

export function extractExamJson(rawText) {
  const text = String(rawText ?? '').trim().replace(/^\uFEFF/, '')
  if (!text) throw new Error('本次编题没有返回内容，请重新编题')
  const candidates = [text, ...stripFences(text), ...findBalancedObjects(text)]
  for (const candidate of candidates) {
    try {
      const value = JSON.parse(candidate)
      if (value && typeof value === 'object' && !Array.isArray(value)) {
        if (Array.isArray(value.questions) || Array.isArray(value.sections) ||
          typeof value.title === 'string' || typeof value.note === 'string') return value
      }
    } catch {
      // 继续尝试下一个候选片段。
    }
  }
  throw new Error('组卷结果不完整，请重新编题')
}

function numberFrom(value, fallback = 0) {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string') {
    const match = value.match(/-?\d+(?:\.\d+)?/)
    if (match) return Number(match[0])
  }
  return fallback
}

function normalizeOptions(raw) {
  if (!Array.isArray(raw)) return []
  const options = []
  const seen = new Set()
  raw.forEach((item, index) => {
    const text = typeof item === 'string'
      ? item.trim()
      : cleanText(item?.text ?? item?.label ?? item?.content ?? '', 4000)
    if (!text) return
    let id = String(item && typeof item === 'object' ? item.id ?? item.key ?? '' : '').trim().toUpperCase()
    if (!id) id = String.fromCharCode(65 + index)
    if (seen.has(id)) throw new Error('选项编号重复：' + id)
    seen.add(id)
    options.push({ id, text })
  })
  return options
}

function normalizeChoiceAnswer(raw, options) {
  const rawValue = Array.isArray(raw) ? raw.join('') : String(raw ?? '')
  const ids = [...new Set((rawValue.toUpperCase().match(/[A-Z]/g) || []))]
    .filter(id => options.some(option => option.id === id))
    .sort()
  if (!ids.length) throw new Error('选择题缺少有效答案')
  return ids.join('')
}

function normalizeIntegerAnswer(raw) {
  const value = Array.isArray(raw) ? raw.join(',') : String(raw ?? '')
  const parts = value.normalize('NFKC').trim().split(/\s*[,、;]\s*|\s+/).filter(Boolean)
  if (!parts.length || parts.some(part => !/^\d+$/.test(part))) {
    throw new Error('整数填空答案须为非负整数，多空用逗号分隔')
  }
  return parts.map(part => part.replace(/^0+(?=\d)/, '')).join(',')
}

function normalizeAccepted(raw, fallback) {
  const list = Array.isArray(raw) ? raw : raw == null ? [] : [raw]
  const accepted = []
  for (const item of [fallback, ...list]) {
    const text = cleanText(typeof item === 'string' ? item : item?.value ?? item?.text ?? '', 2000)
    if (text && !accepted.includes(text)) accepted.push(text)
  }
  return accepted
}

function inferType(raw, stem) {
  const explicit = String(raw.type ?? raw.kind ?? raw.questionType ?? '').trim().toLowerCase()
  const hasOptions = Array.isArray(raw.options) && raw.options.length > 0
  const answer = Array.isArray(raw.answer) ? raw.answer.join('') : String(raw.answer ?? '')
  if (['single', '单选', '单选题'].includes(explicit)) return 'single'
  if (['multiple', '多选', '多选题'].includes(explicit)) return 'multiple'
  if (['integers', 'integer', 'fill', 'blank', '填空', '填空题'].includes(explicit)) return 'integers'
  if (['short', 'text', 'formula', 'logic', '简答', '简答题'].includes(explicit)) return 'short'
  if (['written', 'proof', 'calculation', 'essay', '解答', '解答题', '证明', '证明题', '计算', '计算题'].includes(explicit)) return 'written'
  if (hasOptions) return [...new Set(answer.toUpperCase().match(/[A-Z]/g) || [])].length > 1 ? 'multiple' : 'single'
  if (raw.blanks != null || /填空/.test(stem)) return 'integers'
  if (/证明|计算/.test(stem)) return 'written'
  return 'short'
}

function normalizeQuestion(raw, index, fallbackSection = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('第 ' + (index + 1) + ' 题格式错误')
  }
  let id = String(raw.id ?? raw.number ?? '').trim()
  if (!id) id = 'q' + (index + 1)
  id = id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40) || 'q' + (index + 1)
  const stem = cleanText(raw.stem ?? raw.question ?? raw.content ?? '', 6000)
  if (!stem) throw new Error('第 ' + (index + 1) + ' 题缺少题干')
  const rawScore = raw.score ?? raw.points ?? raw.value ?? raw.maxScore
  const score = Math.round(numberFrom(rawScore, 0))
  if (!Number.isFinite(score) || score <= 0) {
    throw new Error('第 ' + (index + 1) + ' 题缺少有效分值')
  }
  const type = inferType(raw, stem)
  const options = type === 'single' || type === 'multiple' ? normalizeOptions(raw.options) : []
  if ((type === 'single' || type === 'multiple') && options.length < 2) {
    throw new Error('第 ' + (index + 1) + ' 题选择题缺少至少两个选项')
  }
  const rawAnswer = raw.answer?.value ?? raw.answer
  let answer = ''
  let acceptedAnswers = []
  let blanks = 0
  if (type === 'single' || type === 'multiple') {
    answer = normalizeChoiceAnswer(rawAnswer, options)
    if (type === 'single' && answer.length !== 1) {
      throw new Error('第 ' + (index + 1) + ' 题单选题只能有一个答案')
    }
  } else if (type === 'integers') {
    answer = normalizeIntegerAnswer(rawAnswer)
    blanks = answer.split(',').length
  } else {
    answer = cleanText(typeof rawAnswer === 'string' ? rawAnswer : rawAnswer?.text ?? rawAnswer?.value ?? '', 6000)
    if (!answer) throw new Error('第 ' + (index + 1) + ' 题缺少参考答案')
    if (type === 'short') {
      acceptedAnswers = normalizeAccepted(raw.acceptedAnswers ?? raw.accepted ?? raw.answer?.accepted, answer)
      if (acceptedAnswers.length > 12) acceptedAnswers = acceptedAnswers.slice(0, 12)
    }
  }
  const explanation = cleanText(raw.explanation ?? raw.analysis ?? raw.solution ?? raw.answer?.explanation ?? '', 8000)
  const rubric = cleanText(raw.rubric ?? raw.scoring ?? raw.grading ?? raw.answer?.rubric ?? '', 8000)
  const sectionId = cleanText(String(raw.sectionId ?? raw.section ?? fallbackSection.id ?? ''), 60) ||
    'section-' + (Math.floor(index / 4) + 1)
  const sectionTitle = cleanText(raw.sectionTitle ?? raw.sectionName ?? fallbackSection.title ?? '', 160) ||
    '第 ' + (index + 1) + ' 题'
  const paperQuestion = {
    id,
    number: index + 1,
    sectionId,
    sectionTitle,
    type,
    typeLabel: EXAM_TYPE_LABELS[type],
    stem,
    score,
    ...(options.length ? { options } : {}),
    ...(type === 'integers' ? { blanks } : {})
  }
  const answerItem = {
    type,
    mode: type,
    answer,
    score,
    ...(type === 'short' ? { acceptedAnswers } : {}),
    ...(explanation ? { explanation } : {}),
    ...(rubric ? { rubric } : {})
  }
  return { paperQuestion, answerItem }
}

export function parseExamPaper(rawText, { name = '', now = Date.now() } = {}) {
  const root = typeof rawText === 'string' ? extractExamJson(rawText) : rawText
  if (!root || typeof root !== 'object' || Array.isArray(root)) {
    throw new Error('组卷结果格式不完整，请重新编题')
  }
  const rawQuestions = []
  if (Array.isArray(root.questions) && root.questions.length) {
    root.questions.forEach(question => rawQuestions.push({ raw: question, section: {} }))
  } else if (Array.isArray(root.sections) && root.sections.length) {
    root.sections.forEach((section, sectionIndex) => {
      if (!section || typeof section !== 'object') return
      const title = cleanText(section.title ?? section.name ?? section.sectionTitle ?? '', 160) ||
        '第 ' + (sectionIndex + 1) + ' 部分'
      const id = cleanText(String(section.id ?? section.sectionId ?? ''), 60) || 'section-' + (sectionIndex + 1)
      const list = Array.isArray(section.questions) ? section.questions
        : Array.isArray(section.items) ? section.items : []
      for (const question of list) rawQuestions.push({ raw: question, section: { id, title } })
    })
  }
  if (!rawQuestions.length) throw new Error('组卷结果没有题目，请重新编题')
  if (rawQuestions.length > 80) throw new Error('组卷结果题量异常，请重新编题')

  const questions = []
  const answerIndex = {}
  let previousSection = {}
  rawQuestions.forEach(({ raw, section }, index) => {
    const effectiveSection = section.title ? section : previousSection
    const { paperQuestion, answerItem } = normalizeQuestion(raw, index, effectiveSection)
    if (answerIndex[paperQuestion.id]) throw new Error('题目编号重复：' + paperQuestion.id)
    if (paperQuestion.sectionTitle) previousSection = { id: paperQuestion.sectionId, title: paperQuestion.sectionTitle }
    questions.push(paperQuestion)
    answerIndex[paperQuestion.id] = answerItem
  })

  const computedTotal = questions.reduce((sum, question) => sum + question.score, 0)
  const declaredTotal = Math.round(numberFrom(root.totalScore ?? root.score, 0))
  const totalScore = computedTotal || declaredTotal
  let note = cleanText(root.note ?? root.description ?? '', 3000)
  if (!/自编/.test(note) || !/模拟/.test(note)) {
    note = '本卷为自编/模拟练习，不是真题、官方样题、真题预测或押题。' + (note ? ' ' + note : '')
  }
  const title = cleanText(root.title ?? '', 200) || (name ? name + ' 自编模拟练习卷' : '自编模拟练习卷')
  return {
    paper: {
      name,
      title,
      note,
      isMock: true,
      sourceSkill: EXAM_SKILL_ID,
      totalScore,
      questionCount: questions.length,
      sections: [...new Set(questions.map(question => question.sectionTitle))].map(sectionTitle => ({
        title: sectionTitle,
        questions: questions.filter(question => question.sectionTitle === sectionTitle)
          .map(question => question.id)
      })),
      questions
    },
    answerIndex
  }
}

function normalizeShortAnswer(raw) {
  return String(raw ?? '')
    .normalize('NFKC')
    .trim()
    .toLowerCase()
    .replace(/\\land\b/g, '∧')
    .replace(/\\lor\b/g, '∨')
    .replace(/\\neg\b/g, '¬')
    .replace(/\\rightarrow\b|\\to\b/g, '→')
    .replace(/\\leftrightarrow\b|\\iff\b/g, '↔')
    .replace(/\\forall\b/g, '∀')
    .replace(/\\exists\b/g, '∃')
    .replace(/\\(?:left|right)\b/g, '')
    .replace(/[${}]/g, '')
    .replace(/\s+/g, '')
    .replace(/[～~]/g, '¬')
    .replace(/=>|->|→|⇒/g, '→')
    .replace(/<=>|<->|↔|⇔/g, '↔')
    .replace(/&/g, '∧')
    .replace(/\|/g, '∨')
}

function normalizeChoiceInput(raw) {
  const ids = String(raw ?? '').toUpperCase().match(/[A-Z]/g) || []
  return [...new Set(ids)].sort().join('')
}

function normalizeIntegerInput(raw) {
  const input = String(raw ?? '').normalize('NFKC').trim()
  if (!input) return ''
  const parts = input.split(/\s*[,、;]\s*|\s+/).filter(Boolean)
  if (!parts.length || parts.some(part => !/^\d+$/.test(part))) return null
  return parts.map(part => part.replace(/^0+(?=\d)/, '')).join(',')
}

export function gradeExamAnswer(question, answerItem, rawInput) {
  const input = typeof rawInput === 'string' ? rawInput : String(rawInput ?? '')
  const trimmed = input.trim()
  const maxScore = question.score
  if (!answerItem) {
    return { input, status: 'invalid', right: false, score: 0, maxScore, message: '缺少答案索引' }
  }
  if (!trimmed) {
    return { input, status: 'unanswered', right: false, score: 0, maxScore, message: '未作答' }
  }
  if (question.type === 'single' || question.type === 'multiple') {
    const normalized = normalizeChoiceInput(trimmed)
    const optionIds = new Set((question.options || []).map(option => option.id))
    const ids = [...normalized]
    const valid = ids.length > 0 && ids.every(id => optionIds.has(id)) &&
      (question.type === 'multiple' || ids.length === 1)
    if (!valid) {
      return { input, normalized, status: 'invalid', right: false, score: 0, maxScore, message: '选项无效' }
    }
    const right = normalized === normalizeChoiceInput(answerItem.answer)
    return {
      input,
      normalized,
      status: right ? 'correct' : 'wrong',
      right,
      score: right ? maxScore : 0,
      maxScore,
      message: right ? '回答正确' : '回答有误'
    }
  }
  if (question.type === 'integers') {
    const normalized = normalizeIntegerInput(trimmed)
    if (normalized === null) {
      return { input, normalized: '', status: 'invalid', right: false, score: 0, maxScore, message: '请填写非负整数，多空用逗号分隔' }
    }
    const expected = normalizeIntegerInput(answerItem.answer)
    if (normalized.split(',').length !== expected.split(',').length) {
      return { input, normalized, status: 'invalid', right: false, score: 0, maxScore,
        message: '需要填写 ' + expected.split(',').length + ' 个整数' }
    }
    const right = normalized === expected
    return {
      input,
      normalized,
      status: right ? 'correct' : 'wrong',
      right,
      score: right ? maxScore : 0,
      maxScore,
      message: right ? '回答正确' : '回答有误'
    }
  }
  if (question.type === 'short') {
    if (trimmed.length > 2000) {
      return { input, normalized: '', status: 'invalid', right: false, score: 0, maxScore, message: '答案过长' }
    }
    const normalized = normalizeShortAnswer(trimmed)
    const accepted = (answerItem.acceptedAnswers?.length ? answerItem.acceptedAnswers : [answerItem.answer])
      .map(normalizeShortAnswer)
    const right = accepted.includes(normalized)
    return {
      input,
      normalized,
      status: right ? 'correct' : 'wrong',
      right,
      score: right ? maxScore : 0,
      maxScore,
      message: right ? '回答正确' : '回答有误'
    }
  }
  if (question.type === 'written') {
    if (trimmed.length > 6000) {
      return { input, status: 'invalid', right: null, score: 0, maxScore, message: '作答过长' }
    }
    return { input, status: 'pending', right: null, score: 0, maxScore, message: '待对照参考答案自评' }
  }
  return { input, status: 'invalid', right: false, score: 0, maxScore, message: '未知题型' }
}

export function examSelfScore(score, fraction) {
  const max = Number(score) || 0
  if (fraction <= 0) return 0
  if (fraction >= 1) return max
  return Math.ceil(max / 2)
}

export function gradeExam(record, now = Date.now()) {
  const questions = record?.paper?.questions ?? []
  const items = {}
  const pending = []
  const unanswered = []
  let score = 0
  let objectiveScore = 0
  let subjectiveScore = 0
  let correctCount = 0
  for (const question of questions) {
    const rawInput = record.answers?.[question.id]?.input ?? ''
    const answerItem = record.answerIndex?.[question.id]
    const graded = gradeExamAnswer(question, answerItem, rawInput)
    let item = { ...graded }
    const subjective = question.type === 'short' || question.type === 'written'
    if (subjective) {
      const selfScore = record.answers?.[question.id]?.selfScore
      if (item.status === 'unanswered' || !isExamAnswerGiven(rawInput)) {
        item = { ...item, status: 'unanswered', right: null, score: 0, message: '未作答' }
        unanswered.push(question.id)
      } else if (item.status === 'invalid') {
        // 超长等格式错误不进入自评。
      } else if (Number.isFinite(selfScore)) {
        const normalized = Math.max(0, Math.min(question.score, Math.round(selfScore)))
        item = {
          ...item,
          status: 'self',
          right: null,
          score: normalized,
          selfScore: normalized,
          message: '已对照参考答案自评'
        }
      } else if (question.type === 'written') {
        item = { ...item, status: 'pending', right: null, score: 0, message: '待对照参考答案自评' }
        pending.push(question.id)
      } else if (item.status === 'wrong') {
        // 简答按接受答案自动对照；未匹配时保留参考答案与自评入口，由用户判断等价写法。
        item = { ...item, message: '未自动匹配参考答案，请对照自评' }
      }
      subjectiveScore += item.score
    } else {
      if (item.status === 'unanswered') unanswered.push(question.id)
      objectiveScore += item.score
    }
    if (item.status === 'correct') correctCount++
    score += item.score
    items[question.id] = item
  }
  return {
    score,
    totalScore: record?.paper?.totalScore ?? questions.reduce((sum, q) => sum + q.score, 0),
    objectiveScore,
    subjectiveScore,
    correctCount,
    pending,
    unanswered,
    items,
    gradedAt: now
  }
}

export function startExamRecord(record, now = Date.now()) {
  if (!record || record.status !== 'ready' || !record.paper?.questions?.length) return record
  record.status = 'in_progress'
  record.startedAt ??= now
  record.updatedAt = now
  const questions = record.paper.questions
  if (!questions.some(question => question.id === record.lastQuestionId)) {
    const next = questions.find(question => !isExamAnswerGiven(record.answers?.[question.id]?.input)) || questions[0]
    record.lastQuestionId = next.id
  }
  return record
}

export function declineExamRecord(record, now = Date.now()) {
  if (!record) return record
  record.declinedAt = now
  record.updatedAt = now
  return record
}

export function exitExamRecord(record, now = Date.now()) {
  if (!record || record.status !== 'in_progress') return record
  record.lastExitedAt = now
  record.updatedAt = now
  if (!Array.isArray(record.exits)) record.exits = []
  record.exits.push({ at: now, questionId: record.lastQuestionId ?? null })
  return record
}

export function submitExamRecord(record, now = Date.now()) {
  if (!record || !record.paper?.questions?.length) return record
  if (!['ready', 'in_progress'].includes(record.status)) return record
  record.status = 'submitted'
  record.startedAt ??= now
  record.submittedAt = now
  record.updatedAt = now
  record.result = gradeExam(record, now)
  return record
}

// 重考沿用同一份试卷与答案索引，只重置作答与考试状态。
export function retakeExamRecord(record, now = Date.now()) {
  if (!record || record.status !== 'submitted' || !record.paper?.questions?.length) return record
  record.status = 'ready'
  record.answers = {}
  record.lastQuestionId = null
  record.declinedAt = null
  record.startedAt = null
  record.lastExitedAt = null
  record.submittedAt = null
  record.result = null
  record.exits = []
  record.updatedAt = now
  return record
}

export function selfScoreExamRecord(record, questionId, fraction, now = Date.now()) {
  if (!record || record.status !== 'submitted') return record
  const question = record.paper?.questions?.find(item => item.id === questionId)
  if (!question || !['short', 'written'].includes(question.type)) return record
  const answers = record.answers && typeof record.answers === 'object' ? record.answers : {}
  const previous = answers[questionId] || {}
  if (!isExamAnswerGiven(previous.input)) return record
  const graded = gradeExamAnswer(question, record.answerIndex?.[questionId], previous.input)
  if (graded.status === 'invalid' || graded.status === 'unanswered') return record
  const value = examSelfScore(question.score, fraction)
  record.answers = {
    ...answers,
    [questionId]: {
      ...previous,
      selfScore: value,
      selfFraction: fraction,
      selfScoredAt: now,
      updatedAt: now
    }
  }
  record.updatedAt = now
  record.result = gradeExam(record, now)
  return record
}

export function buildExamTaskContext(record) {
  return [
    '<exam_composition_task>',
    '试卷编号：' + record.name,
    '创建日期：' + examDateName(record.createdAt),
    '任务：使用 tdxl-discrete-math-question-writer SKILL 编写一套同等学力申硕离散数学与组合数学自编模拟练习卷。',
    '要求：按 4/6/16/14 模板出满 11 题、总分 40 分；卷首和 note 字段必须标注“自编/模拟练习”，不得包装成真题、官方样题、真题预测或押题；本任务未提供单独考频文件，不得声称高频、必考或引用考频。',
    '输出：只返回一个 JSON 对象，包含 title、note、totalScore、questions；不要代码围栏或额外说明。',
    '</exam_composition_task>'
  ].join('\n')
}

export function buildExamPrompt(record) {
  return [
    '请严格按 SKILL「tdxl-discrete-math-question-writer」完成以下模拟试卷，输出 JSON。',
    '试卷编号：' + record.name + '（创建日期 ' + examDateName(record.createdAt) + '）',
    '组卷要求：',
    '1. 按技能中的 4/6/16/14 分值模板出满 11 题（逻辑符号表达 2 题×2 分；填空 3 题×2 分；计算 3 题共 16 分；证明 3 题共 14 分），总分 40 分；题号只用于本卷。',
    '2. 所有题目和说明都标注“自编/模拟练习”，不编造真题题号、教材页码、考试年份、官方考频或押题信息；本次没有单独考频文件，不得宣称高频或必考。',
    '3. 同步给出每题参考答案、解析和评分标准，写入每道题的 answer、explanation、rubric 字段，供程序生成答案索引。',
    '4. 只输出一个合法 JSON 对象，不要 Markdown 代码围栏、前后说明或多余字段。',
    '',
    'JSON 结构：',
    '{',
    '  "title": "自编模拟练习卷标题",',
    '  "note": "本卷为自编/模拟练习，不是真题、官方样题、真题预测或押题。",',
    '  "totalScore": 40,',
    '  "questions": [',
    '    {',
    '      "id": "q1",',
    '      "sectionId": "logic",',
    '      "sectionTitle": "一、用逻辑符号表达语句",',
    '      "type": "single | multiple | integers | short | written",',
    '      "stem": "题干",',
    '      "options": [{"id":"A","text":"选项"}],',
    '      "blanks": 1,',
    '      "score": 2,',
    '      "answer": "A / 1,2 / 参考答案",',
    '      "acceptedAnswers": ["等价参考答案"],',
    '      "explanation": "解析",',
    '      "rubric": "分步评分标准"',
    '    }',
    '  ]',
    '}',
    '字段约束：',
    '- single/multiple 必须提供至少两个 options，answer 为正确选项 ID（多选按字母顺序，如 AC）。',
    '- integers 的 answer 用逗号分隔非负整数；short 的 answer 为短答案，acceptedAnswers 列出可接受等价写法（仅 short 使用）。',
    '- 用逻辑符号表达语句和填空优先使用 single/multiple/integers/short，其中 single/multiple/integers 自动判分；short 先按 acceptedAnswers 自动对照，未匹配时支持对照参考答案自评。',
    '- 计算题、证明题及需要人工判断的简答题使用 written，并在 answer 写参考答案、rubric 写分步评分标准；交卷后对照参考答案自评。',
    '- 每题必须有正整数 score，所有题目 score 之和为 40。'
  ].join('\n')
}
