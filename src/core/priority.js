// E 的同步纯函数。只读画像与考频，不访问界面、存储或当前时间。
const MAX_ITEMS = 3

function libraryTotals(frequency) {
  const totals = new Map()
  const counts = frequency?.counts ?? {}
  for (const [topicId, values] of Object.entries(counts)) {
    if (!Array.isArray(values) || !values.length) continue
    if (!values.every(n => Number.isInteger(n) && n >= 0)) continue
    totals.set(topicId, values.reduce((sum,n) => sum + n,0))
  }
  return totals
}

function validScore(score) {
  return Number.isFinite(score) && score >= 0 && score <= 100 ? score : null
}

function examLabel(total) {
  return total === null ? '考频未知' : '五年模拟共 ' + total + ' 题'
}

function retestReason({ total }) {
  return '到期复测：' + examLabel(total) + '，完成独立复测后更新掌握度。'
}

function weakReason({ total, score, priority }) {
  const grade = score === null ? '训练得分待测' : '训练得分 ' + Math.round(score * 10) / 10
  const weight = priority === null ? '暂不计算优先级' : '优先级 ' + priority.toFixed(1)
  return '薄弱项：' + examLabel(total) + '，' + grade + '，' + weight + '。'
}

function optionalReason({ total }) {
  return '初测已正确：' + examLabel(total) + '，可选自主巩固。'
}

function isSubmitted(stage) {
  return stage?.submittedAt !== null && stage?.submittedAt !== undefined
}

function dueRetest(row,now) {
  if (!row?.retest || typeof row.retest.questionId !== 'string' || isSubmitted(row.retest)) return null
  if (!Number.isFinite(row.due) || now < row.due) return null
  return { topicId:row.topicId, questionId:row.retest.questionId, stage:'retest' }
}

function openVariant(row) {
  if (!row?.variant || typeof row.variant.questionId !== 'string' || isSubmitted(row.variant)) return null
  return row.variant.questionId
}

function byWeight(a,b) {
  if (a.priority === null && b.priority === null) return a.topicId < b.topicId ? -1 : 1
  if (a.priority === null) return 1
  if (b.priority === null) return -1
  if (b.priority !== a.priority) return b.priority - a.priority
  return a.topicId < b.topicId ? -1 : 1
}

// profile 由 D 提供：{initialComplete,allCorrect,rows:[{topicId,score,maxHint,due,initial,variant,retest}]}
// rows 覆盖全部训练点；items 为推荐，optional 为自主巩固。两组仅在初测完成后生成。
export function recommend(profile, frequency, now) {
  if (!Number.isFinite(now)) throw new RangeError('now 须为毫秒时间戳')
  const source = Array.isArray(profile?.rows) ? profile.rows : []
  const totals = libraryTotals(frequency)
  let maxTotal = 0
  for (const total of totals.values()) maxTotal = Math.max(maxTotal,total)

  const rows = source
    .filter(row => typeof row?.topicId === 'string')
    .map(row => {
      const total = totals.has(row.topicId) ? totals.get(row.topicId) : null
      const score = validScore(row.score)
      const priority = total === null || score === null || maxTotal === 0
        ? null : 100 * total / maxTotal * (1 - score / 100)
      return { topicId:row.topicId, total, priority }
    })

  if (!profile?.initialComplete) return { rows, items:[], optional:[] }

  const weight = new Map(rows.map(row => [row.topicId,row]))
  const due = []
  const weak = []
  const optional = []
  for (const row of source) {
    const measured = weight.get(row.topicId)
    if (!measured) continue
    const base = { ...measured, score:validScore(row.score) }
    const retest = dueRetest(row,now)
    if (retest) {
      due.push({ ...retest, priority:measured.priority, reason:retestReason(base) })
      continue
    }
    const questionId = openVariant(row)
    if (!questionId) continue
    if (isSubmitted(row.initial) && row.initial.correct === false) {
      weak.push({ topicId:row.topicId, questionId, stage:'variant',
        priority:measured.priority, reason:weakReason(base) })
    } else if (row.initial?.correct === true) {
      optional.push({ topicId:row.topicId, questionId, stage:'variant',
        priority:measured.priority, reason:optionalReason(base) })
    }
  }

  const strip = ({topicId,questionId,stage,reason}) => ({ topicId, questionId, stage, reason })
  return {
    rows,
    items:[...due.sort(byWeight), ...weak.sort(byWeight)].slice(0,MAX_ITEMS).map(strip),
    optional:optional.sort(byWeight).map(strip)
  }
}
