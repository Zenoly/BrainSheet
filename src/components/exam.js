import { escapeHtml as esc } from '#app/components/html'
import {
  EXAM_TYPE_LABELS,
  EXAM_GRADE_LABELS,
  examSelfScore,
  examStats,
  examStatusLabel,
  isExamAnswerGiven
} from '#app/core/mock-exam'

export function examTime(value) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleString('zh-CN', { dateStyle: 'short', timeStyle: 'short' })
}

function typeLabel(question) {
  return question?.typeLabel || EXAM_TYPE_LABELS[question?.type] || question?.type || ''
}

function recordMeta(record) {
  const parts = []
  const stats = examStats(record)
  parts.push('创建 ' + examTime(record.createdAt))
  if (record.paper) parts.push('共 ' + stats.total + ' 题 · 满分 ' + stats.totalScore + ' 分')
  if (record.startedAt) parts.push('开始 ' + examTime(record.startedAt))
  if (record.declinedAt && !record.startedAt) parts.push('暂缓开始 ' + examTime(record.declinedAt))
  if (record.lastExitedAt) parts.push('最近退出 ' + examTime(record.lastExitedAt))
  if (record.submittedAt) parts.push('交卷 ' + examTime(record.submittedAt))
  return parts.join(' · ')
}

function recordActions(record) {
  const id = esc(record.id)
  if (record.status === 'composing') {
    return '<button class="ai-ghost" data-exam-action="view-compose" data-id="' + id + '">查看编题进度</button>'
  }
  if (record.status === 'failed') {
    return '<button class="ai-primary" data-exam-action="retry" data-id="' + id + '">重新编题</button>' +
      '<button class="ai-ghost" data-exam-action="view-compose" data-id="' + id + '">查看编题状态</button>'
  }
  if (record.status === 'ready') {
    return '<button class="ai-primary" data-exam-action="open-prompt" data-id="' + id + '">' +
      (record.declinedAt ? '再次查看并开始' : '查看并开始考试') + '</button>'
  }
  if (record.status === 'in_progress') {
    return '<button class="ai-primary" data-exam-action="resume" data-id="' + id + '">继续考试</button>' +
      '<button class="ai-ghost" data-exam-action="open-prompt" data-id="' + id + '">试卷信息</button>'
  }
  if (record.status === 'submitted') {
    return '<button class="ai-primary" data-exam-action="result" data-id="' + id + '">查看成绩与解析</button>' +
      '<button class="ai-ghost" data-exam-action="retake" data-id="' + id + '">重考</button>'
  }
  return ''
}

export function renderExamHome(records) {
  const list = [...(Array.isArray(records) ? records : [])]
    .sort((a, b) => (b.createdAt - a.createdAt) || b.name.localeCompare(a.name))
  const items = list.map(record => {
    const stats = examStats(record)
    const result = record.result
    const extra = result
      ? '<p class="exam-record-score">得分 <strong>' + esc(result.score) + '</strong> / ' +
        esc(result.totalScore) + ' 分' +
        (result.pending?.length ? ' · 待自评 ' + result.pending.length + ' 题' : '') + '</p>'
      : record.paper
        ? '<p class="exam-record-progress">已答 ' + stats.answered + ' / ' + stats.total + ' 题</p>'
        : ''
    const title = record.paper?.title
      ? '<p class="exam-record-title">' + esc(record.paper.title) + '</p>'
      : record.process?.error
        ? '<p class="exam-record-title">' + esc(record.process.error) + '</p>'
        : ''
    return '<article class="exam-record" data-record="' + esc(record.id) + '">' +
      '<div class="exam-record-head"><strong>' + esc(record.name) + '</strong>' +
      '<span class="exam-status" data-status="' + esc(record.status) + '">' +
      esc(examStatusLabel(record)) + '</span></div>' +
      title + extra +
      '<small class="exam-record-meta">' + esc(recordMeta(record)) + '</small>' +
      '<div class="exam-record-actions">' + recordActions(record) + '</div>' +
      '</article>'
  }).join('')
  return '<div class="exam-home">' +
    '<section class="exam-hero">' +
    '<div><h3>AI 智能编卷</h3>' +
    '<p class="exam-note">按考试大纲（第三版）与题型结构，智能编写自编模拟练习卷、参考答案与评分标准。' +
    '本入口只提供自编/模拟练习，不是真题、官方样题、真题预测或押题。</p></div>' +
    '<button class="ai-primary" data-exam-action="new" id="exam-new">新建模拟考试</button></section>' +
    '<p class="exam-policy">组卷模板：11 题 / 40 分（逻辑符号表达 4 分、填空 6 分、计算 16 分、证明 14 分）；题号仅用于本卷。</p>' +
    '<section class="exam-history" aria-label="历史模拟考试">' +
    '<div class="exam-history-head"><h3>我的试卷</h3><small>按创建日期 + 编号保存</small></div>' +
    (items || '<p class="exam-empty">还没有模拟试卷。点击“新建模拟考试”开始生成第一套自编/模拟练习卷。</p>') +
    '</section></div>'
}

export function renderExamComposing(record) {
  const composing = record.status === 'composing'
  const failed = record.status === 'failed'
  const cancelled = failed && record.process?.cancelled
  const id = esc(record.id)
  const stage = record.process?.stage || '正在准备组卷…'
  const title = failed ? (cancelled ? '已取消编题' : '编题未完成') : '正在智能编题'
  const note = composing
    ? '正在结合考试大纲与题型结构生成自编模拟练习卷，请稍候。关闭弹窗不会中断，完成后会询问是否开始考试。'
    : cancelled
      ? '本次组卷已停止，试卷尚未生成；可以重新编题或返回试卷列表。'
      : '本次编题没有生成可用试卷，你可以重新发起编题。'
  const error = failed && !cancelled
    ? '<div class="exam-error" role="alert">' + esc(record.process?.error || '编题未完成，请重新编题') + '</div>'
    : ''
  const thinking = composing
    ? '<div class="exam-thinking" role="status" aria-live="polite">' +
      '<div class="exam-spinner" aria-hidden="true"></div>' +
      '<div><strong id="exam-stage">' + esc(stage) + '</strong>' +
      '<small>系统会自动整理题目、参考答案与评分标准，无需手动操作。</small></div></div>'
    : ''
  return '<div class="exam-compose">' +
    '<div class="exam-topbar"><span class="exam-tag">' + esc(record.name) + '</span>' +
    '<span class="exam-status" data-status="' + esc(record.status) + '">' +
    esc(examStatusLabel(record)) + '</span></div>' +
    '<h3>' + title + '</h3>' +
    '<p class="exam-note">' + note + '</p>' +
    error + thinking +
    '<div class="pb-row exam-actions">' +
    (composing
      ? '<button class="ai-ghost ai-danger" data-exam-action="cancel-compose" data-id="' + id + '">取消编题</button>'
      : '') +
    (failed
      ? '<button class="ai-primary" data-exam-action="retry" data-id="' + id + '">重新编题</button>'
      : '') +
    '<button class="ai-ghost" data-exam-action="back">返回试卷列表</button>' +
    '</div></div>'
}

function paperSections(paper) {
  const groups = []
  for (const question of paper?.questions || []) {
    let group = groups.find(item => item.title === question.sectionTitle)
    if (!group) {
      group = { title: question.sectionTitle, count: 0, score: 0 }
      groups.push(group)
    }
    group.count++
    group.score += question.score
  }
  return groups
}

export function renderExamPrompt(record) {
  const paper = record.paper
  const stats = examStats(record)
  const sections = paperSections(paper)
  const id = esc(record.id)
  const declined = record.declinedAt
    ? '<p class="exam-pending">已记录“暂不开始”于 ' + esc(examTime(record.declinedAt)) +
      '，试卷和答案索引已保存在本机，可随时重新开始。</p>'
    : ''
  return '<div class="exam-prompt">' +
    '<div class="exam-topbar"><span class="exam-tag">' + esc(record.name) + '</span>' +
    '<span class="exam-status" data-status="' + esc(record.status) + '">' +
    esc(examStatusLabel(record)) + '</span></div>' +
    '<h3>' + esc(paper?.title || record.name + ' 自编模拟练习卷') + '</h3>' +
    '<p class="exam-note">' + esc(paper?.note || '本卷为自编/模拟练习，不是真题、官方样题、真题预测或押题。') + '</p>' +
    '<div class="exam-paper-meta"><strong>共 ' + stats.total + ' 题</strong><span>满分 ' + stats.totalScore +
    ' 分</span><span>自编/模拟练习</span><span>创建 ' + esc(examTime(record.createdAt)) + '</span></div>' +
    '<div class="exam-outline"><strong>试卷结构</strong>' +
    (sections.length
      ? '<ul>' + sections.map(section => '<li><span>' + esc(section.title) + '</span><small>' +
        section.count + ' 题 · ' + section.score + ' 分</small></li>').join('') + '</ul>'
      : '<p class="exam-note">暂无题目</p>') +
    '</div>' +
    declined +
    '<p class="exam-question-ask">是否现在开始考试？</p>' +
    '<div class="pb-row exam-actions">' +
    '<button class="ai-primary" data-exam-action="start" data-id="' + id + '">开始考试</button>' +
    '<button class="ai-ghost" data-exam-action="decline" data-id="' + id + '">暂不开始</button>' +
    '<button class="ai-ghost" data-exam-action="back">返回试卷列表</button>' +
    '</div>' +
    '<p class="exam-note">选择“暂不开始”会记录你的决定并保留试卷；进入考试后作答进度也会自动保存。</p>' +
    '</div>'
}

function optionText(question, ids) {
  const options = question.options || []
  return String(ids || '').toUpperCase().split('').map(id => {
    const option = options.find(item => item.id === id)
    return id + (option ? '. ' + option.text : '')
  }).join('\n')
}

function userAnswerText(question, input) {
  const raw = String(input ?? '').trim()
  if (!raw) return '未作答'
  if (question.type === 'single' || question.type === 'multiple') return optionText(question, raw) || raw
  return raw
}

function correctAnswerText(question, answerItem) {
  if (!answerItem) return '未提供参考答案'
  if (question.type === 'single' || question.type === 'multiple') {
    return optionText(question, answerItem.answer) || answerItem.answer
  }
  return answerItem.answer
}

export function renderExamQuestionCard(record, questionId) {
  const questions = record.paper?.questions || []
  if (!questions.length) return '<p class="exam-empty">试卷没有题目。</p>'
  const index = Math.max(0, questions.findIndex(item => item.id === questionId))
  const question = questions[index] || questions[0]
  const input = record.answers?.[question.id]?.input ?? ''
  const choices = (question.options || []).map(option => {
    const pressed = String(input).toUpperCase().includes(option.id)
    return '<button type="button" class="pb-choice" data-exam-action="pick" data-id="' +
      esc(option.id) + '" aria-pressed="' + pressed + '"><b>' + esc(option.id) + '</b>' +
      esc(option.text) + '</button>'
  }).join('')
  let field = ''
  if (choices) {
    field = choices
  } else if (question.type === 'written') {
    field = '<textarea id="exam-answer" class="exam-textarea" rows="7" maxlength="6000" aria-label="填写答案" ' +
      'placeholder="写出计算或证明过程，交卷后对照参考答案与评分标准自评">' + esc(input) + '</textarea>'
  } else {
    const placeholder = question.type === 'integers'
      ? '填写 ' + (question.blanks || 1) + ' 个非负整数，多空用逗号分隔'
      : question.type === 'short'
        ? '填写简短答案，交卷后可对照参考答案自评'
        : '填写简短答案'
    const max = question.type === 'integers' ? 200 : 2000
    field = '<input id="exam-answer" class="pb-answer" maxlength="' + max + '" aria-label="填写答案" ' +
      'placeholder="' + esc(placeholder) + '" autocomplete="off" value="' + esc(input) + '">'
  }
  const hint = question.type === 'multiple' ? '多选：可选择多个选项' : ''
  return '<div class="pb-row"><strong>第 ' + (index + 1) + ' 题 / ' + questions.length + '</strong>' +
    '<small>' + esc(typeLabel(question)) + ' · ' + esc(question.score) + ' 分' +
    (hint ? ' · ' + hint : '') + '</small></div>' +
    '<p class="pb-caption">' + esc(question.sectionTitle || '') + '</p>' +
    '<h2>' + esc(question.stem) + '</h2>' + field +
    '<div class="pb-row pb-nav">' +
    '<button type="button" data-exam-action="prev" ' + (index <= 0 ? 'disabled' : '') + '>上一题</button>' +
    '<small>' + (index + 1) + ' / ' + questions.length + '</small>' +
    '<button type="button" data-exam-action="next" ' + (index >= questions.length - 1 ? 'disabled' : '') +
    '>下一题</button></div>'
}

export function renderExamTaking(record, questionId) {
  const questions = record.paper?.questions || []
  if (!questions.length) return '<p class="exam-empty">试卷没有题目。</p>'
  const current = questions.find(item => item.id === questionId) || questions[0]
  const stats = examStats(record)
  const grid = questions.map((question, index) => {
    const answered = isExamAnswerGiven(record.answers?.[question.id]?.input)
    const classes = ['exam-grid-btn']
    if (answered) classes.push('is-answered')
    if (question.id === current.id) classes.push('is-current')
    return '<button type="button" class="' + classes.join(' ') + '" data-exam-action="jump" data-qid="' +
      esc(question.id) + '" aria-pressed="' + (question.id === current.id) + '" aria-label="第 ' +
      (index + 1) + ' 题' + (answered ? '，已作答' : '，未作答') + '">' + (index + 1) + '</button>'
  }).join('')
  const declined = record.declinedAt
    ? '<p class="exam-note">此前已记录“暂不开始”于 ' + esc(examTime(record.declinedAt)) + '。</p>'
    : ''
  return '<div id="exam-practice" class="exam-practice">' +
    '<div class="exam-topbar"><div class="exam-topbar-left"><span class="exam-tag">' +
    esc(record.name) + '</span><span class="exam-status" data-status="in_progress">进行中</span>' +
    '<span class="exam-tag exam-tag-mock">自编/模拟练习</span></div>' +
    '<span class="exam-note">' + esc(record.paper?.title || '') + '</span></div>' +
    '<p class="exam-note exam-question-note">' + esc(record.paper?.note || '') + '</p>' +
    '<div class="pb-layout"><article class="coach-exercise"><div id="pb-card">' +
    renderExamQuestionCard(record, current.id) +
    '</div><p id="exam-notice" role="alert"></p></article>' +
    '<section class="coach-progress exam-side">' +
    '<div class="pb-row"><strong>作答进度</strong>' +
    '<small id="exam-answered">' + stats.answered + ' / ' + stats.total + ' 已答</small></div>' +
    '<p class="exam-side-meta">' + esc(record.name) + ' · 满分 ' + stats.totalScore + ' 分</p>' +
    '<div class="exam-grid" aria-label="题号导航">' + grid + '</div>' +
    '<div class="pb-row exam-side-actions">' +
    '<button type="button" class="ai-ghost" data-exam-action="exit" data-id="' + esc(record.id) +
    '">保存并退出</button>' +
    '<button type="button" class="ai-primary" data-exam-action="submit" data-id="' + esc(record.id) +
    '">交卷并评分</button></div>' +
    declined +
    '<p class="exam-note">作答进度会自动保存在本机。交卷后客观题自动判分，计算/证明题对照参考答案与分步评分标准自评。</p>' +
    '</section></div></div>'
}

export function renderExamResult(record) {
  const paper = record.paper
  const questions = paper?.questions || []
  const result = record.result
  if (!result) return '<p class="exam-empty">暂无评分结果。</p>'
  const review = questions.map((question, index) => {
    const item = result.items?.[question.id] || {
      input: record.answers?.[question.id]?.input ?? '',
      status: 'unanswered',
      score: 0,
      maxScore: question.score,
      message: '未作答'
    }
    const answerItem = record.answerIndex?.[question.id]
    const correct = correctAnswerText(question, answerItem)
    const accepted = question.type === 'short' && answerItem?.acceptedAnswers?.length > 1
      ? '<p><strong>可接受等价答案：</strong>' + esc(answerItem.acceptedAnswers.join(' ｜ ')) + '</p>'
      : ''
    const options = (question.options || []).length
      ? '<ul class="exam-option-list">' + question.options.map(option =>
        '<li><b>' + esc(option.id) + '</b>' + esc(option.text) + '</li>').join('') + '</ul>'
      : ''
    const selfScore = record.answers?.[question.id]?.selfScore
    const selfFraction = record.answers?.[question.id]?.selfFraction
    const subjective = question.type === 'short' || question.type === 'written'
    const selfControls = subjective && isExamAnswerGiven(item.input) && item.status !== 'invalid'
      ? '<div class="exam-selfscore"><strong>' +
        (question.type === 'short'
          ? (item.status === 'correct' ? '已自动匹配参考答案，也可自评调整' : '未自动匹配，请对照参考答案自评')
          : '对照评分标准自评') + '</strong><div class="pb-row">' +
        [[1, '满分 ' + question.score + ' 分'], [0.5, '部分 ' + examSelfScore(question.score, 0.5) + ' 分'], [0, '0 分']]
          .map(([fraction, label]) => {
            const pressed = Number.isFinite(selfScore) && (selfFraction === fraction ||
              (!Number.isFinite(selfFraction) && selfScore === examSelfScore(question.score, fraction)))
            return '<button type="button" class="ai-ghost" data-exam-action="self-score" data-id="' +
              esc(question.id) + '" data-score="' + fraction + '" aria-pressed="' + pressed + '">' +
              label + '</button>'
          }).join('') + '</div></div>'
      : ''
    const tone = ['correct', 'self'].includes(item.status) ? ''
      : ['wrong', 'invalid', 'unanswered'].includes(item.status) ? ' pb-wrong' : ''
    return '<article class="exam-review" data-question="' + esc(question.id) + '">' +
      '<div class="exam-review-head"><strong>第 ' + (index + 1) + ' 题</strong>' +
      '<span>' + esc(typeLabel(question)) + ' · ' + esc(item.score ?? 0) + ' / ' +
      esc(question.score) + ' 分</span>' +
      '<span class="exam-status" data-status="' + esc(item.status) + '">' +
      esc(EXAM_GRADE_LABELS[item.status] || item.message || '已判分') + '</span></div>' +
      '<p class="exam-stem">' + esc(question.stem) + '</p>' + options +
      '<div class="pb-result' + tone + '">' +
      '<strong>' + esc(item.message || EXAM_GRADE_LABELS[item.status] || '') + ' · 得分 ' +
      esc(item.score ?? 0) + ' / ' + esc(question.score) + '</strong>' +
      '<p><strong>你的作答：</strong>' + esc(userAnswerText(question, item.input)) + '</p>' +
      '<p><strong>参考答案：</strong>' + esc(correct) + '</p>' + accepted +
      (answerItem?.explanation ? '<p><strong>解析：</strong>' + esc(answerItem.explanation) + '</p>' : '') +
      (answerItem?.rubric ? '<p><strong>评分标准：</strong>' + esc(answerItem.rubric) + '</p>' : '') +
      selfControls + '</div></article>'
  }).join('')
  const pending = result.pending?.length
    ? '<p class="exam-pending" role="status">还有 ' + result.pending.length +
      ' 道计算/证明题待对照参考答案自评，当前总分暂未计入这些题目。</p>'
    : ''
  return '<div class="exam-result">' +
    '<header class="exam-result-head">' +
    '<div class="exam-topbar"><span class="exam-tag">' + esc(record.name) + '</span>' +
    '<span class="exam-status" data-status="submitted">已完成</span></div>' +
    '<h3>' + esc(paper?.title || record.name + ' 自编模拟练习卷') + '</h3>' +
    '<div class="exam-score"><strong>' + esc(result.score) + '</strong><span>/ ' +
    esc(result.totalScore) + ' 分</span></div>' +
    '<div class="exam-result-stats"><span>客观题自动判分 ' + esc(result.objectiveScore) + ' 分</span>' +
    '<span>简答/计算/证明自评 ' + esc(result.subjectiveScore) + ' 分</span>' +
    '<span>正确 ' + esc(result.correctCount) + ' 题</span>' +
    '<span>未作答 ' + esc(result.unanswered?.length ?? 0) + ' 题</span></div>' +
    pending +
    '<p class="exam-note">交卷 ' + esc(examTime(record.submittedAt)) + ' · ' +
    esc(paper?.note || '本卷为自编/模拟练习，不是真题、官方样题、真题预测或押题。') + '</p>' +
    '<div class="pb-row exam-actions"><button type="button" class="ai-ghost" data-exam-action="back">' +
    '返回试卷列表</button></div></header>' +
    '<section class="exam-review-list" aria-label="逐题成绩与解析">' + review + '</section>' +
    '</div>'
}
