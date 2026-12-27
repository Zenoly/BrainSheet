import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { buildPage } from '../scripts/build.mjs'
import { createSkillEngine } from '#app/ai/skills'
import { createAgent } from '#app/ai/agent'
import {
  EXAM_SKILL_ID,
  EXAM_STORAGE_KEY,
  buildExamPrompt,
  buildExamTaskContext,
  createExamRecord,
  declineExamRecord,
  exitExamRecord,
  extractExamJson,
  findExam,
  gradeExam,
  gradeExamAnswer,
  isExamAnswerGiven,
  loadExams,
  nextExamName,
  parseExamPaper,
  persistExams,
  retakeExamRecord,
  selfScoreExamRecord,
  startExamRecord,
  submitExamRecord
} from '#app/core/mock-exam'
import { createExamController } from '#app/core/exam-controller'
import {
  renderExamComposing,
  renderExamHome,
  renderExamPrompt,
  renderExamResult,
  renderExamTaking
} from '#app/components/exam'

const baseline = JSON.parse(readFileSync(new URL('../data/skills.json', import.meta.url), 'utf8'))
const encoder = new TextEncoder()

function streamResponse(chunks) {
  const body = new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk))
      controller.close()
    }
  })
  return new Response(body, { status: 200, headers: { 'Content-Type': 'text/event-stream' } })
}

function jsonResponse(data) {
  return new Response(JSON.stringify(data), { status: 200, headers: { 'Content-Type': 'application/json' } })
}

function samplePaper(name = '2026-12-27-01') {
  return {
    title: '离散数学自编模拟练习卷（测试）',
    note: '',
    totalScore: 40,
    questions: [
      {
        id: 'q1', sectionId: 'logic', sectionTitle: '一、用逻辑符号表达语句',
        type: 'single', stem: '设论域为实数，选择正确形式化。',
        options: [{ id: 'A', text: '(∀x)(P(x)→Q(x))' }, { id: 'B', text: '(∃x)(P(x)∧¬Q(x))' }],
        score: 2, answer: 'A', explanation: '按蕴涵定义。', rubric: '选对得 2 分。'
      },
      {
        id: 'q2', sectionId: 'logic', sectionTitle: '一、用逻辑符号表达语句',
        type: 'multiple', stem: '选出等价式。',
        options: [{ id: 'A', text: 'P→Q' }, { id: 'B', text: '¬P∨Q' }, { id: 'C', text: 'P∧Q' }],
        score: 2, answer: ['B', 'A'], explanation: '蕴涵等值式。'
      },
      {
        id: 'q3', sectionId: 'fill', sectionTitle: '二、填空题',
        type: 'integers', stem: '传递闭包中有 ____ 个有序对。',
        score: 2, answer: '006', explanation: '枚举可得 6。'
      },
      {
        id: 'q4', sectionId: 'fill', sectionTitle: '二、填空题',
        type: 'short', stem: '写出 ¬(P∧Q) 的等价式。',
        score: 2, answer: '¬P∨¬Q', acceptedAnswers: ['P→¬Q 的否定', '\\neg P \\lor \\neg Q'], explanation: '德摩根律。'
      },
      {
        id: 'q5', sectionId: 'calc', sectionTitle: '三、计算题',
        type: 'written', stem: '求解递推关系。',
        score: 4, answer: 'a_n=(n+1)2^n', explanation: '特征根法。', rubric: '特征方程 1 分，通解 2 分，结果 1 分。'
      }
    ]
  }
}

test('列表日期编号按创建日期 + 当天序号生成，不依赖数组位置', () => {
  const now = new Date(2026, 11, 27, 10, 0, 0).getTime()
  assert.equal(nextExamName([], now), '2026-12-27-01')
  const records = [
    { name: '2026-12-27-02', createdAt: now },
    { name: '2026-12-26-09', createdAt: now - 86400000 },
    { name: '2026-12-27-07', createdAt: now }
  ]
  assert.equal(nextExamName(records, now), '2026-12-27-08')
  const created = createExamRecord(records, now)
  assert.equal(created.id, '2026-12-27-08')
  assert.equal(created.status, 'composing')
  assert.equal(created.declinedAt, null)
  assert.deepEqual(created.exits, [])
})

test('试卷与答案索引同时解析，保留自编/模拟口径并拒绝残缺答案', () => {
  const parsed = parseExamPaper(JSON.stringify(samplePaper()), { name: '2026-12-27-01' })
  assert.equal(parsed.paper.name, '2026-12-27-01')
  assert.equal(parsed.paper.sourceSkill, EXAM_SKILL_ID)
  assert.equal(parsed.paper.isMock, true)
  assert.match(parsed.paper.note, /自编/)
  assert.match(parsed.paper.note, /模拟/)
  assert.match(parsed.paper.note, /不是真题/)
  assert.equal(parsed.paper.questionCount, 5)
  assert.equal(parsed.paper.totalScore, 12)
  assert.equal(parsed.paper.questions[2].type, 'integers')
  assert.equal(parsed.paper.questions[2].blanks, 1)
  assert.equal(parsed.answerIndex.q1.answer, 'A')
  assert.equal(parsed.answerIndex.q2.answer, 'AB')
  assert.equal(parsed.answerIndex.q3.answer, '6')
  assert.deepEqual(parsed.answerIndex.q4.acceptedAnswers, ['¬P∨¬Q', 'P→¬Q 的否定', '\\neg P \\lor \\neg Q'])
  assert.equal(parsed.answerIndex.q4.mode, 'short')
  assert.equal(parsed.answerIndex.q5.rubric, '特征方程 1 分，通解 2 分，结果 1 分。')
  assert.equal(parsed.paper.sections.length, 3)
  assert.deepEqual(parsed.paper.sections[0].questions, ['q1', 'q2'])

  const wrapped = '```json\n' + JSON.stringify(samplePaper()) + '\n```'
  assert.equal(parseExamPaper(wrapped, { name: 'n' }).paper.questions.length, 5)
  const prose = '生成结果如下：\n' + JSON.stringify(samplePaper()) + '\n以上。'
  assert.equal(extractExamJson(prose).questions.length, 5)

  const missingAnswer = samplePaper()
  delete missingAnswer.questions[0].answer
  assert.throws(() => parseExamPaper(JSON.stringify(missingAnswer)), /缺少有效答案/)
  const missingStem = samplePaper()
  missingStem.questions[0].stem = '   '
  assert.throws(() => parseExamPaper(JSON.stringify(missingStem)), /缺少题干/)
  const duplicate = samplePaper()
  duplicate.questions[1].id = 'q1'
  assert.throws(() => parseExamPaper(JSON.stringify(duplicate)), /题目编号重复/)
  assert.throws(() => parseExamPaper('not json'), /组卷结果不完整/)
  assert.throws(() => parseExamPaper('{"title":"空"}'), /没有题目/)
})

test('答案索引与模拟考试评分区分客观题自动判分和主观题自评', () => {
  const parsed = parseExamPaper(samplePaper(), { name: '2026-12-27-01' })
  const record = { paper: parsed.paper, answerIndex: parsed.answerIndex, answers: {} }

  assert.equal(gradeExamAnswer(parsed.paper.questions[0], parsed.answerIndex.q1, 'a').status, 'correct')
  assert.equal(gradeExamAnswer(parsed.paper.questions[1], parsed.answerIndex.q2, 'BA').status, 'correct')
  assert.equal(gradeExamAnswer(parsed.paper.questions[1], parsed.answerIndex.q2, 'A').status, 'wrong')
  assert.equal(gradeExamAnswer(parsed.paper.questions[2], parsed.answerIndex.q3, '6').status, 'correct')
  assert.equal(gradeExamAnswer(parsed.paper.questions[2], parsed.answerIndex.q3, '6,7').status, 'invalid')
  assert.equal(gradeExamAnswer(parsed.paper.questions[3], parsed.answerIndex.q4, '\\neg P \\lor \\neg Q').status, 'correct')
  assert.equal(gradeExamAnswer(parsed.paper.questions[3], parsed.answerIndex.q4, 'P∧Q').status, 'wrong')
  const pendingWritten = gradeExamAnswer(parsed.paper.questions[4], parsed.answerIndex.q5, '解：……')
  assert.equal(pendingWritten.status, 'pending')
  assert.equal(pendingWritten.right, null)

  record.answers.q1 = { input: 'A' }
  record.answers.q2 = { input: 'AB' }
  record.answers.q3 = { input: '6' }
  record.answers.q5 = { input: '解：……' }
  const result = gradeExam(record, 100)
  assert.equal(result.objectiveScore, 6)
  assert.equal(result.correctCount, 3)
  assert.deepEqual(result.pending, ['q5'])
  assert.deepEqual(result.unanswered, ['q4'])
  assert.equal(result.score, 6)

  record.answers.q5.selfScore = 3
  record.answers.q5.selfFraction = 1
  const updated = gradeExam(record, 110)
  assert.equal(updated.score, 9)
  assert.equal(updated.subjectiveScore, 3)
  assert.equal(updated.pending.length, 0)
  assert.equal(updated.items.q5.status, 'self')

  const blankWritten = { paper: parsed.paper, answerIndex: parsed.answerIndex, answers: { q5: { input: '   ' } } }
  const blank = gradeExam(blankWritten, 120)
  assert.equal(blank.items.q5.status, 'unanswered')
  assert(blank.unanswered.includes('q5'))
  assert.equal(blank.pending.length, 0)

  // 简答题先按接受答案自动对照；未匹配或等价写法可由用户对照参考答案自评调整。
  const shortRecord = {
    status: 'submitted',
    paper: parsed.paper,
    answerIndex: parsed.answerIndex,
    answers: { q4: { input: 'P∧Q' } }
  }
  const shortWrong = gradeExam(shortRecord, 130)
  assert.equal(shortWrong.items.q4.status, 'wrong')
  assert.match(shortWrong.items.q4.message, /未自动匹配参考答案/)
  assert.equal(shortWrong.subjectiveScore, 0)
  selfScoreExamRecord(shortRecord, 'q4', 0.5, 140)
  assert.equal(shortRecord.result.items.q4.status, 'self')
  assert.equal(shortRecord.result.items.q4.score, 1)
  assert.equal(shortRecord.result.subjectiveScore, 1)
  assert.equal(shortRecord.answers.q4.selfFraction, 0.5)
  shortRecord.answers.q4.input = '¬P∨¬Q'
  delete shortRecord.answers.q4.selfScore
  delete shortRecord.answers.q4.selfFraction
  const shortMatched = gradeExam(shortRecord, 150)
  assert.equal(shortMatched.items.q4.status, 'correct')
  assert.equal(shortMatched.items.q4.score, 2)
  assert.equal(shortMatched.subjectiveScore, 2)
  assert.equal(shortMatched.objectiveScore, 0)
})

test('拒绝开始、中途退出、交卷与主观题自评都写入状态并可恢复', () => {
  const parsed = parseExamPaper(samplePaper(), { name: '2026-12-27-01' })
  const now = new Date(2026, 11, 27, 11, 0, 0).getTime()
  const record = createExamRecord([], now)
  record.paper = parsed.paper
  record.answerIndex = parsed.answerIndex
  record.status = 'ready'

  declineExamRecord(record, now + 1000)
  assert.equal(record.declinedAt, now + 1000)
  assert.equal(record.status, 'ready')

  startExamRecord(record, now + 2000)
  assert.equal(record.status, 'in_progress')
  assert.equal(record.startedAt, now + 2000)
  assert.ok(record.lastQuestionId)

  record.answers.q1 = { input: 'A' }
  record.lastQuestionId = 'q2'
  exitExamRecord(record, now + 3000)
  assert.equal(record.lastExitedAt, now + 3000)
  assert.equal(record.exits.length, 1)
  assert.equal(record.exits[0].questionId, 'q2')
  assert.equal(record.status, 'in_progress')
  assert.equal(record.answers.q1.input, 'A')

  record.answers.q5 = { input: '证明过程' }
  submitExamRecord(record, now + 4000)
  assert.equal(record.status, 'submitted')
  assert.equal(record.submittedAt, now + 4000)
  assert.equal(record.result.score, 2)
  assert.deepEqual(record.result.pending, ['q5'])

  selfScoreExamRecord(record, 'q5', 1, now + 5000)
  assert.equal(record.result.score, 6)
  assert.equal(record.result.pending.length, 0)
  assert.equal(record.answers.q5.selfFraction, 1)
  assert.equal(record.answers.q5.selfScore, 4)

  persistExams([record], () => fakeStorage(storage))
  const loaded = loadExams(() => fakeStorage(storage))
  assert.equal(loaded.length, 1)
  assert.equal(loaded[0].status, 'submitted')
  assert.equal(loaded[0].exits.length, 1)
  assert.equal(loaded[0].result.score, 6)
  assert.equal(findExam(loaded, record.id).id, record.id)

  retakeExamRecord(record, now + 6000)
  assert.equal(record.status, 'ready')
  assert.deepEqual(record.answers, {})
  assert.equal(record.lastQuestionId, null)
  assert.equal(record.declinedAt, null)
  assert.equal(record.startedAt, null)
  assert.equal(record.lastExitedAt, null)
  assert.equal(record.submittedAt, null)
  assert.equal(record.result, null)
  assert.deepEqual(record.exits, [])
  assert.equal(record.paper.questions.length, 5)
  assert.equal(record.answerIndex.q1.answer, 'A')
  assert.equal(record.updatedAt, now + 6000)
})

const storage = new Map()
function fakeStorage(map = storage) {
  return {
    getItem: key => map.has(key) ? map.get(key) : null,
    setItem: (key, value) => { map.set(key, String(value)) }
  }
}

test('命题任务上下文只引用命题 Skill，不声称考频或押题', async () => {
  const record = createExamRecord([], new Date(2026, 11, 27, 10).getTime())
  const context = buildExamTaskContext(record)
  assert.match(context, /<exam_composition_task>/)
  assert.match(context, /自编\/模拟练习/)
  assert.match(context, /未提供单独考频文件/)
  assert.match(context, /不得包装成真题/)
  const prompt = buildExamPrompt(record)
  assert.match(prompt, /4\/6\/16\/14/)
  assert.match(prompt, /JSON/)
  assert.match(prompt, /答案索引|参考答案/)
  assert.doesNotMatch(prompt, /押题信息可以|保证押中/)

  const providerCalls = []
  const fetchImpl = async (url, init = {}) => {
    const target = String(url)
    if (target === 'https://cdn.test/skills.json') return jsonResponse({ version: 'test', skills: [] })
    if (target === 'https://api.openai.com/v1/chat/completions') {
      providerCalls.push(JSON.parse(init.body))
      return streamResponse([
        'data: {"choices":[{"delta":{"content":"{\\"title\\":\\"自编模拟\\",\\"questions\\":[]}"}}]}\n\n',
        'data: [DONE]\n\n'
      ])
    }
    throw new Error('unexpected request ' + target)
  }
  const skillEngine = createSkillEngine({
    cdnUrl: 'https://cdn.test/skills.json',
    fallback: baseline,
    fetchImpl,
    ttlMs: 0
  })
  const agent = createAgent({
    keyStore: { get: async id => id === 'openai' ? {
      provider: 'openai', apiKey: 'sk-exam-secret', baseUrl: 'https://api.openai.com/v1', model: 'gpt-test'
    } : null },
    skillEngine,
    fetchImpl
  })
  const result = await agent.run({
    providerId: 'openai',
    model: 'gpt-test',
    messages: [{ role: 'user', content: prompt }],
    context,
    task: { heading: '当前任务：模拟考试编题', intro: '保持 JSON 与模拟口径。' },
    skillIds: [EXAM_SKILL_ID],
    maxTokens: 4096
  })
  assert.match(result.text, /自编模拟/)
  assert.equal(providerCalls.length, 1)
  const body = providerCalls[0]
  assert.equal(body.max_tokens, 4096)
  const system = body.messages[0].content
  assert.match(system, /tdxl-discrete-math-question-writer/)
  assert.match(system, /当前任务：模拟考试编题/)
  assert.match(system, /exam_composition_task/)
  assert.doesNotMatch(system, /knowledge-point-explainer/)
  assert.doesNotMatch(system, /brainsheet-tutor/)
  assert.ok(!JSON.stringify(body).includes('sk-exam-secret'))
})

test('模拟考试界面渲染转义模型内容，并保留模拟口径与答案展示', () => {
  const parsed = parseExamPaper(JSON.stringify(samplePaper()), { name: '<img src=x onerror=1>' })
  assert.ok(parsed.paper.name.startsWith('<img'))
  const record = {
    ...createExamRecord([], new Date(2026, 11, 27, 10).getTime()),
    id: '2026-12-27-01',
    name: '2026-12-27-01',
    status: 'ready',
    paper: parsed.paper,
    answerIndex: parsed.answerIndex
  }
  const home = renderExamHome([record])
  assert.match(home, /模拟考试/)
  assert.match(home, /新建模拟考试/)
  assert.match(home, /自编\/模拟练习/)
  assert.match(home, /2026-12-27-01/)
  assert.ok(!home.includes('<img src=x'))
  assert.doesNotMatch(home, /重考/)
  const completedHome = renderExamHome([{
    ...record,
    status: 'submitted',
    result: { score: 2, totalScore: 2, pending: [] }
  }])
  assert.match(completedHome, /data-exam-action="result"[^>]*>查看成绩与解析<\/button><button[^>]*data-exam-action="retake"[^>]*>重考<\/button>/)

  const escaping = parseExamPaper(JSON.stringify({
    title: '<script>alert(1)</script>',
    note: '<b>自编模拟</b>',
    totalScore: 2,
    questions: [{
      id: 'q1', type: 'single', stem: '<img src=x onerror=alert(1)>',
      options: [{ id: 'A', text: '<b>A</b>' }, { id: 'B', text: '&B' }],
      score: 2, answer: 'A', explanation: '<i>解</i>', rubric: '<u>评</u>'
    }]
  }), { name: '2026-12-27-02' })
  const record2 = {
    ...createExamRecord([], new Date(2026, 11, 27, 10).getTime()),
    id: '2026-12-27-02',
    name: '2026-12-27-02',
    status: 'ready',
    paper: escaping.paper,
    answerIndex: escaping.answerIndex
  }
  const prompt = renderExamPrompt(record2)
  assert.ok(!prompt.includes('<script>alert(1)</script>'))
  assert.ok(prompt.includes('&lt;script&gt;alert(1)&lt;/script&gt;'))
  assert.match(prompt, /是否现在开始考试/)
  assert.match(prompt, /开始考试/)
  assert.match(prompt, /暂不开始/)

  startExamRecord(record2, Date.now())
  record2.answers.q1 = { input: 'A' }
  const taking = renderExamTaking(record2, 'q1')
  assert.ok(!taking.includes('<img src=x onerror=alert(1)>'))
  assert.match(taking, /第 1 题 \/ 1/)
  assert.match(taking, /交卷并评分/)
  assert.match(taking, /保存并退出/)

  submitExamRecord(record2, Date.now())
  const result = renderExamResult(record2)
  assert.ok(!result.includes('<i>解</i>'))
  assert.match(result, /已完成/)
  assert.match(result, /得分 2 \/ 2/)
  assert.match(result, /你的作答/)
  assert.match(result, /参考答案/)
  assert.ok(result.includes('&lt;i&gt;解&lt;/i&gt;'))

  const shortParsed = parseExamPaper(JSON.stringify({ title: '自编模拟', totalScore: 2, questions: [{
    id: 's1', type: 'short', stem: '写出等价式。', score: 2, answer: '¬P∨¬Q', acceptedAnswers: ['P→¬Q 的否定']
  }] }), { name: '2026-12-27-03' })
  const shortResultRecord = {
    ...record2,
    paper: shortParsed.paper,
    answerIndex: shortParsed.answerIndex,
    answers: { s1: { input: 'P∧Q' } }
  }
  submitExamRecord(shortResultRecord, Date.now())
  const shortResult = renderExamResult(shortResultRecord)
  assert.match(shortResult, /未自动匹配，请对照参考答案自评/)
  assert.match(shortResult, /可接受等价答案/)
  assert.match(shortResult, /data-exam-action="self-score" data-id="s1"/)

  const failed = {
    ...record,
    status: 'failed',
    process: {
      startedAt: 1, finishedAt: 2, cancelled: false, stage: '正在编写题目与参考答案…',
      error: '<b>失败</b>', events: [{ at: 1, text: '<x>' }], partial: '{"raw":true}', raw: '{"raw":true}'
    }
  }
  const composing = renderExamComposing(failed)
  assert.ok(!composing.includes('<b>失败</b>'))
  assert.ok(composing.includes('&lt;b&gt;失败&lt;/b&gt;'))
  assert.match(composing, /重新编题/)
  assert.ok(!composing.includes('{"raw":true}'))
  assert.ok(!composing.includes('exam-spinner'))

  const runningFailed = renderExamComposing({
    ...record,
    status: 'composing',
    process: failed.process
  })
  assert.match(runningFailed, /exam-spinner/)
  assert.match(runningFailed, /正在编写题目与参考答案/)
  assert.ok(!runningFailed.includes('{"raw":true}'))
  assert.ok(!runningFailed.includes('SKILL') && !runningFailed.includes('等待模型返回'))
})

test('离线页包含模拟考试入口、弹窗、模块与样式', () => {
  const html = buildPage()
  assert.match(html, /data-exam="open"/)
  assert.match(html, /模拟数据/)
  assert.match(html, /模拟考试/)
  assert.match(html, /id="exam-dialog"/)
  assert.match(html, /id="exam-body"/)
  assert.match(html, /<dialog id="exam-dialog"[\s\S]*data-exam-action="close"/)
  assert.match(html, /<dialog id="exam-dialog"[\s\S]*type="button" class="icon"[^>]*data-exam-action="close"/)
  assert.match(html, /#app\/core\/exam-controller/)
  assert.match(html, /#app\/components\/exam/)
  assert.match(html, /\.exam-entry/)
})

function fakeExamControllerEnv({ keyRecords = [{ provider: 'openai', model: 'gpt-test', updatedAt: 1 }], agent } = {}) {
  const listeners = new Map()
  const dialogListeners = new Map()
  const modal = { scrollTop: 0 }
  const stageNode = { textContent: '' }
  const body = {
    innerHTML: '',
    querySelector: selector => selector === '#exam-stage' ? stageNode : null,
    querySelectorAll: () => []
  }
  const title = { textContent: '' }
  const dialog = {
    open: false,
    showModal() { this.open = true },
    close() {
      if (!this.open) return
      this.open = false
      for (const fn of dialogListeners.get('close') || []) fn()
    },
    addEventListener(type, fn) {
      if (!dialogListeners.has(type)) dialogListeners.set(type, [])
      dialogListeners.get(type).push(fn)
    },
    querySelector: () => modal,
    contains: node => node?.insideExam === true,
    getBoundingClientRect: () => ({ left: 0, right: 100, top: 0, bottom: 100 }),
    dataset: {}
  }
  const doc = {
    getElementById(id) {
      if (id === 'exam-dialog') return dialog
      if (id === 'exam-body') return body
      if (id === 'exam-title') return title
      return null
    },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, [])
      listeners.get(type).push(fn)
    }
  }
  const map = new Map()
  const storage = fakeStorage(map)
  const notes = []
  let openKeysCalls = 0
  const controller = createExamController({
    agent,
    keyStore: { list: async () => keyRecords },
    openKeys: () => { openKeysCalls++ },
    notify: text => notes.push(text),
    getStorage: () => storage,
    document: doc,
    now: () => new Date(2026, 11, 27, 10, 0, 0).getTime()
  })
  const click = (button) => {
    const action = button ? { insideExam: true, dataset: button.dataset, disabled: !!button.disabled } : null
    for (const fn of listeners.get('click') || []) {
      fn({
        target: { closest: selector => selector === '[data-exam-action]' ? action : null },
        preventDefault() {}
      })
    }
  }
  const clickRaw = dataset => {
    for (const fn of listeners.get('click') || []) {
      fn({
        target: { closest: selector => selector === '[data-exam-action]' ? {
          insideExam: true, dataset, disabled: false
        } : null },
        preventDefault() {}
      })
    }
  }
  const flush = async () => {
    for (let i = 0; i < 8; i++) await new Promise(resolve => setTimeout(resolve, 0))
  }
  const clickBackdrop = () => {
    for (const fn of listeners.get('click') || []) {
      fn({
        target: dialog,
        clientX: -20,
        clientY: -20,
        preventDefault() {}
      })
    }
  }
  return { controller, dialog, body, title, map, storage, notes, click, clickRaw, clickBackdrop, flush, modal, stageNode, getOpenKeys: () => openKeysCalls }
}

test('控制器复用 Agent 与 SKILL，防重复编题，并保存拒绝、退出、交卷与自评记录', async () => {
  const calls = []
  let resolveAgent
  const agent = {
    run(options) {
      calls.push(options)
      return new Promise(resolve => { resolveAgent = resolve })
    }
  }
  const env = fakeExamControllerEnv({ agent })
  env.controller.open()
  assert.equal(env.dialog.open, true)
  assert.match(env.body.innerHTML, /新建模拟考试/)

  // 连点两次“新建模拟考试”，agent 只能被调用一次。
  env.clickRaw({ examAction: 'new' })
  env.clickRaw({ examAction: 'new' })
  await env.flush()
  assert.equal(calls.length, 1)
  assert.equal(calls[0].skillIds[0], EXAM_SKILL_ID)
  assert.match(calls[0].context, /exam_composition_task/)
  assert.match(calls[0].messages[0].content, /4\/6\/16\/14/)
  assert.ok(env.notes.some(text => /正在编题/.test(text)))
  assert.match(env.body.innerHTML, /正在智能编题/)
  assert.match(env.body.innerHTML, /exam-spinner/)
  assert.match(env.body.innerHTML, /正在准备组卷/)
  assert.doesNotMatch(env.body.innerHTML, /SKILL|等待模型返回|exam-stream/)

  calls[0].onEvent({ type: 'skills', status: { skills: [{ id: EXAM_SKILL_ID, name: '命题技能' }] } })
  assert.equal(env.stageNode.textContent, '正在规划题型与分值…')
  calls[0].onEvent({ type: 'delta', text: '{"title":' })
  assert.equal(env.stageNode.textContent, '正在编写题目与参考答案…')
  assert.ok(!env.body.innerHTML.includes('“title”') && !env.body.innerHTML.includes('{"title":'))
  resolveAgent({ text: JSON.stringify(samplePaper()) })
  await env.flush()

  const saved = JSON.parse(env.map.get(EXAM_STORAGE_KEY))
  assert.equal(saved.length, 1)
  assert.equal(saved[0].status, 'ready')
  assert.equal(saved[0].paper.questions.length, 5)
  assert.equal(saved[0].answerIndex.q1.answer, 'A')
  assert.match(env.body.innerHTML, /是否现在开始考试/)
  assert.match(env.body.innerHTML, /暂不开始/)

  // 拒绝开始记录 declinedAt，列表仍保留入口与试卷。
  env.clickRaw({ examAction: 'decline', id: saved[0].id })
  await env.flush()
  let stored = JSON.parse(env.map.get(EXAM_STORAGE_KEY))
  assert.ok(stored[0].declinedAt > 0)
  assert.equal(stored[0].status, 'ready')
  assert.match(env.body.innerHTML, /已暂缓开始/)
  assert.match(env.body.innerHTML, /再次查看并开始/)

  // 重新打开确认框并开始考试，作答后退出保存进度。
  env.clickRaw({ examAction: 'open-prompt', id: stored[0].id })
  assert.match(env.body.innerHTML, /是否现在开始考试/)
  env.clickRaw({ examAction: 'start', id: stored[0].id })
  stored = JSON.parse(env.map.get(EXAM_STORAGE_KEY))
  assert.equal(stored[0].status, 'in_progress')
  assert.ok(stored[0].startedAt > 0)
  assert.match(env.body.innerHTML, /交卷并评分/)

  env.clickRaw({ examAction: 'pick', id: 'A' })
  stored = JSON.parse(env.map.get(EXAM_STORAGE_KEY))
  assert.equal(stored[0].answers.q1.input, 'A')

  env.clickRaw({ examAction: 'next' })
  stored = JSON.parse(env.map.get(EXAM_STORAGE_KEY))
  assert.equal(stored[0].lastQuestionId, 'q2')

  env.clickRaw({ examAction: 'exit', id: stored[0].id })
  stored = JSON.parse(env.map.get(EXAM_STORAGE_KEY))
  assert.equal(stored[0].status, 'in_progress')
  assert.ok(stored[0].lastExitedAt > 0)
  assert.equal(stored[0].exits.length, 1)
  assert.equal(stored[0].answers.q1.input, 'A')
  assert.match(env.body.innerHTML, /继续考试/)

  // 继续考试；右上角关闭按钮在作答中应返回列表并保存退出记录，而不是关闭弹窗。
  env.clickRaw({ examAction: 'resume', id: stored[0].id })
  assert.match(env.body.innerHTML, /第 2 题 \/ 5/)
  env.clickRaw({ examAction: 'close' })
  assert.equal(env.dialog.open, true)
  stored = JSON.parse(env.map.get(EXAM_STORAGE_KEY))
  assert.equal(stored[0].status, 'in_progress')
  assert.equal(stored[0].exits.length, 2)
  assert.ok(stored[0].lastExitedAt > 0)
  assert.match(env.body.innerHTML, /继续考试/)
  assert.ok(env.notes.some(text => /作答进度已保存/.test(text)))

  // 再次继续考试，补答案并交卷。
  env.clickRaw({ examAction: 'resume', id: stored[0].id })
  assert.match(env.body.innerHTML, /第 2 题 \/ 5/)
  env.clickRaw({ examAction: 'pick', id: 'A' })
  env.clickRaw({ examAction: 'pick', id: 'B' })
  env.clickRaw({ examAction: 'jump', qid: 'q5' })
  assert.match(env.body.innerHTML, /第 5 题 \/ 5/)
  // 模拟输入框内容，交卷前同步到记录。
  const answerField = { value: '证明过程', addEventListener() {} }
  env.body.querySelector = selector => selector === '#exam-answer' ? answerField : null
  env.clickRaw({ examAction: 'submit', id: stored[0].id })
  stored = JSON.parse(env.map.get(EXAM_STORAGE_KEY))
  assert.equal(stored[0].status, 'submitted')
  assert.ok(stored[0].submittedAt > 0)
  assert.equal(stored[0].result.items.q1.score, 2)
  assert.equal(stored[0].result.items.q2.score, 2)
  assert.deepEqual(stored[0].result.pending, ['q5'])
  assert.match(env.body.innerHTML, /已完成/)
  assert.match(env.body.innerHTML, /待自评/)

  env.clickRaw({ examAction: 'self-score', id: 'q5', score: '0.5' })
  stored = JSON.parse(env.map.get(EXAM_STORAGE_KEY))
  assert.equal(stored[0].answers.q5.selfScore, 2)
  assert.equal(stored[0].answers.q5.selfFraction, 0.5)
  assert.equal(stored[0].result.pending.length, 0)
  assert.equal(stored[0].result.score, 6)

  // 关闭弹窗后再次打开仍从本机恢复已完成试卷。
  env.dialog.close()
  assert.equal(env.dialog.open, false)
  env.controller.open()
  assert.equal(env.dialog.open, true)
  assert.match(env.body.innerHTML, /已完成/)
  assert.match(env.body.innerHTML, /查看成绩与解析/)
  assert.match(env.body.innerHTML, /data-exam-action="retake"[^>]*>重考<\/button>/)
  // 重考沿用同一份试卷，重置作答与考试状态。
  const completedId = saved[0].id
  env.clickRaw({ examAction: 'retake', id: completedId })
  stored = JSON.parse(env.map.get(EXAM_STORAGE_KEY))
  assert.equal(stored.length, 1)
  assert.equal(stored[0].id, completedId)
  assert.equal(stored[0].status, 'ready')
  assert.deepEqual(stored[0].answers, {})
  assert.equal(stored[0].result, null)
  assert.equal(stored[0].startedAt, null)
  assert.equal(stored[0].lastExitedAt, null)
  assert.equal(stored[0].submittedAt, null)
  assert.equal(stored[0].declinedAt, null)
  assert.equal(stored[0].lastQuestionId, null)
  assert.deepEqual(stored[0].exits, [])
  assert.equal(stored[0].paper.questions.length, 5)
  assert.equal(stored[0].answerIndex.q1.answer, 'A')
  assert.equal(env.dialog.open, true)
  assert.match(env.body.innerHTML, /查看并开始考试/)
  assert.match(env.notes.join('\n'), /重置为待开始/)

  // 重考后可以重新进入初始作答状态。
  env.clickRaw({ examAction: 'open-prompt', id: completedId })
  env.clickRaw({ examAction: 'start', id: completedId })
  stored = JSON.parse(env.map.get(EXAM_STORAGE_KEY))
  assert.equal(stored[0].status, 'in_progress')
  assert.deepEqual(stored[0].answers, {})
  assert.match(env.body.innerHTML, /第 1 题 \/ 5/)
  env.clickRaw({ examAction: 'close' })
  stored = JSON.parse(env.map.get(EXAM_STORAGE_KEY))
  assert.equal(env.dialog.open, true)
  assert.equal(stored[0].exits.length, 1)
  assert.match(env.body.innerHTML, /继续考试/)

  // 列表视图点击关闭按钮才关闭弹窗。
  env.clickRaw({ examAction: 'close' })
  assert.equal(env.dialog.open, false)
})

test('未配置模型时提示并打开模型配置，不创建编题记录', async () => {
  const calls = 0
  const env = fakeExamControllerEnv({
    keyRecords: [],
    agent: { run() { throw new Error('不应调用') } }
  })
  env.controller.open()
  env.clickRaw({ examAction: 'new' })
  await env.flush()
  assert.equal(env.getOpenKeys(), 1)
  assert.equal(env.body.innerHTML.includes('新建模拟考试'), true)
  const stored = env.map.get(EXAM_STORAGE_KEY)
  assert.equal(stored === undefined || JSON.parse(stored).length === 0, true)
  assert.ok(env.notes.some(text => /模型配置/.test(text)))
  assert.equal(calls, 0)
})

test('关闭弹窗即视为拒绝开始或中途退出，均持久化保留', async () => {
  const paperText = JSON.stringify(samplePaper())
  const agent = {
    async run(options) {
      options.onEvent({ type: 'skills', status: { skills: [{ id: EXAM_SKILL_ID, name: '命题技能' }] } })
      return { text: paperText }
    }
  }
  const env = fakeExamControllerEnv({ agent })
  env.controller.open()
  env.clickRaw({ examAction: 'new' })
  await env.flush()
  assert.match(env.body.innerHTML, /是否现在开始考试/)
  env.dialog.close()
  let stored = JSON.parse(env.map.get(EXAM_STORAGE_KEY))
  assert.ok(stored[0].declinedAt > 0)
  assert.equal(stored[0].status, 'ready')

  env.controller.open()
  env.clickRaw({ examAction: 'open-prompt', id: stored[0].id })
  env.clickRaw({ examAction: 'start', id: stored[0].id })
  stored = JSON.parse(env.map.get(EXAM_STORAGE_KEY))
  assert.equal(stored[0].status, 'in_progress')
  env.dialog.close()
  stored = JSON.parse(env.map.get(EXAM_STORAGE_KEY))
  assert.equal(stored[0].status, 'in_progress')
  assert.ok(stored[0].lastExitedAt > 0)
  assert.equal(stored[0].exits.length, 1)
  assert.ok(env.notes.some(text => /作答进度已保存/.test(text)))
})


test('编题失败保存错误并可重试，确认框返回列表也记录暂不开始', async () => {
  let attempts = 0
  const agent = {
    async run(options) {
      attempts++
      if (attempts === 1) throw new Error('模拟上游失败 <b>502</b>')
      return { text: JSON.stringify(samplePaper()) }
    }
  }
  const env = fakeExamControllerEnv({ agent })
  env.controller.open()
  env.clickRaw({ examAction: 'new' })
  await env.flush()
  let stored = JSON.parse(env.map.get(EXAM_STORAGE_KEY))
  assert.equal(stored.length, 1)
  assert.equal(stored[0].status, 'failed')
  assert.equal(stored[0].process.error, '模拟上游失败 <b>502</b>')
  assert.ok(env.body.innerHTML.includes('&lt;b&gt;502&lt;/b&gt;'))
  assert.match(env.body.innerHTML, /重新编题/)

  env.clickRaw({ examAction: 'retry', id: stored[0].id })
  await env.flush()
  stored = JSON.parse(env.map.get(EXAM_STORAGE_KEY))
  assert.equal(stored.length, 1)
  assert.equal(stored[0].id, '2026-12-27-01')
  assert.equal(stored[0].status, 'ready')
  assert.equal(attempts, 2)
  assert.match(env.body.innerHTML, /是否现在开始考试/)

  env.clickRaw({ examAction: 'back' })
  stored = JSON.parse(env.map.get(EXAM_STORAGE_KEY))
  assert.ok(stored[0].declinedAt > 0)
  assert.equal(stored[0].status, 'ready')
  assert.match(env.body.innerHTML, /已暂缓开始/)
})


test('从确认开始、成绩与编题子页面点击关闭按钮都返回模拟考试列表', async () => {
  const paperText = JSON.stringify(samplePaper())
  const agent = {
    async run() {
      return { text: paperText }
    }
  }
  const env = fakeExamControllerEnv({ agent })
  env.controller.open()
  env.clickRaw({ examAction: 'new' })
  await env.flush()

  // 点击弹窗外空白处不关闭弹窗，仍停留在确认开始页面。
  env.clickBackdrop()
  assert.equal(env.dialog.open, true)
  assert.match(env.body.innerHTML, /是否现在开始考试/)
  assert.equal(JSON.parse(env.map.get(EXAM_STORAGE_KEY))[0].declinedAt, null)

  // 确认开始页面：点 X 返回列表并标记暂缓开始，不关闭弹窗。
  env.clickRaw({ examAction: 'close' })
  assert.equal(env.dialog.open, true)
  let stored = JSON.parse(env.map.get(EXAM_STORAGE_KEY))
  assert.ok(stored[0].declinedAt > 0)
  assert.equal(stored[0].status, 'ready')
  assert.match(env.body.innerHTML, /新建模拟考试/)
  assert.match(env.body.innerHTML, /再次查看并开始/)
  env.clickBackdrop()
  assert.equal(env.dialog.open, true)
  assert.match(env.body.innerHTML, /新建模拟考试/)

  // 进入并交卷到成绩页面，点击空白处不关闭；点 X 返回列表，弹窗保持打开。
  env.clickRaw({ examAction: 'open-prompt', id: stored[0].id })
  env.clickRaw({ examAction: 'start', id: stored[0].id })
  env.clickRaw({ examAction: 'submit', id: stored[0].id })
  assert.match(env.body.innerHTML, /已完成/)
  env.clickBackdrop()
  assert.equal(env.dialog.open, true)
  assert.match(env.body.innerHTML, /已完成/)
  env.clickRaw({ examAction: 'close' })
  assert.equal(env.dialog.open, true)
  stored = JSON.parse(env.map.get(EXAM_STORAGE_KEY))
  assert.equal(stored[0].status, 'submitted')
  assert.match(env.body.innerHTML, /查看成绩与解析/)
  assert.match(env.body.innerHTML, /重考/)

  // 列表视图关闭弹窗。
  env.clickRaw({ examAction: 'close' })
  assert.equal(env.dialog.open, false)
})

test('编题中点击关闭按钮返回列表，编题继续且完成后停留在列表', async () => {
  let resolveAgent
  const agent = {
    run() {
      return new Promise(resolve => { resolveAgent = resolve })
    }
  }
  const env = fakeExamControllerEnv({ agent })
  env.controller.open()
  env.clickRaw({ examAction: 'new' })
  await env.flush()
  assert.match(env.body.innerHTML, /正在智能编题/)

  env.clickRaw({ examAction: 'close' })
  assert.equal(env.dialog.open, true)
  assert.match(env.body.innerHTML, /新建模拟考试/)
  assert.match(env.body.innerHTML, /查看编题进度/)

  resolveAgent({ text: JSON.stringify(samplePaper()) })
  await env.flush()
  const stored = JSON.parse(env.map.get(EXAM_STORAGE_KEY))
  assert.equal(stored[0].status, 'ready')
  assert.equal(env.dialog.open, true)
  assert.match(env.body.innerHTML, /新建模拟考试/)
  assert.match(env.body.innerHTML, /查看并开始考试/)
  assert.doesNotMatch(env.body.innerHTML, /是否现在开始考试/)
})
