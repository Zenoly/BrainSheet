import { escapeHtml as esc } from '#app/components/html'

// 章节顺序固定为产品目录顺序，总量来自题库实际题目。
const chapterIds = {
  '图论基础':'graph-basics',
  '代数系统':'algebra',
  '命题逻辑':'propositional',
  '集合与关系':'relations',
  '树与平面图':'trees',
  '排列组合':'combinatorics',
  '谓词逻辑':'predicate',
  '母函数与递推':'recurrence',
  '容斥与计数':'inclusion'
}
const statusMeta = {
  passed:{ label:'独立通过', color:'绿色' },
  consolidate:{ label:'待巩固', color:'黄色' },
  weak:{ label:'重点突破', color:'红色' },
  untested:{ label:'尚未测试', color:'灰色' }
}
const stageRank = { practice:0, initial:1, variant:2, retest:3 }
const round = value => Number(value.toFixed(1))

// 同一训练路径的初测、变式和复测只算一项任务，避免重复累计进度。
function tasks(questions) {
  const groups = new Map()
  for (const q of questions) {
    const id = q.pathId ?? q.sameTaskId ?? q.id
    if (!groups.has(id)) groups.set(id,{ module:q.module, questions:[] })
    groups.get(id).questions.push(q)
  }
  return [...groups.values()]
}

function latestSubmission(task, records) {
  let latest = null
  for (const q of task.questions) {
    const record = records[q.id]
    if (record?.first?.submittedAt == null) continue
    const at = record.lastSubmittedAt ?? record.first.submittedAt
    if (!latest || at > latest.at || (at === latest.at && stageRank[q.stage] > stageRank[latest.q.stage])) {
      latest = { at, q, record }
    }
  }
  return latest
}

// 只看最后一次真实提交：复测无提示正确为独立通过，答错说明问题尚未解决。
function taskStatus(task, records) {
  const latest = latestSubmission(task, records)
  if (!latest) return 'untested'
  const { q, record } = latest
  const retest = record.phases?.retest
  if (q.stage === 'retest' && retest?.correct && retest.level === 0) return 'passed'
  return record.result?.right ? 'consolidate' : 'weak'
}

function chapterStatus(statuses) {
  if (!statuses.length) return 'untested'
  if (statuses.includes('weak')) return 'weak'
  if (statuses.includes('consolidate')) return 'consolidate'
  return 'passed'
}

function chapterRows(progress) {
  const questions = progress?.questions ?? []
  const records = progress?.records ?? {}
  const rows = new Map(Object.entries(chapterIds).map(([title,id]) =>
    [id,{ id, title, total:0, done:0, statuses:[] }]))
  for (const task of tasks(questions)) {
    const row = rows.get(chapterIds[task.module])
    if (!row) continue
    row.total++
    const status = taskStatus(task, records)
    if (status === 'untested') continue
    row.done++
    row.statuses.push(status)
  }
  return [...rows.values()].map(row => ({
    ...row,
    percent:row.total ? round(row.done / row.total * 100) : 0,
    status:chapterStatus(row.statuses)
  }))
}

// 完成量只统计真实提交的训练任务；复测和变式不会重复增加初测进度。
export function chapterProgress(progress, limit = 9) {
  const rows = chapterRows(progress)
  const done = rows.reduce((sum,row) => sum + row.done,0)
  const total = rows.reduce((sum,row) => sum + row.total,0)
  const topics = rows.slice(0,limit).map(row =>
    '<article class="profile-topic" data-chapter="' + esc(row.id) + '" data-status="' + row.status + '">' +
    '<div class="profile-line"><strong class="profile-name">' + esc(row.title) + '</strong>' +
    '<div class="profile-track ' + row.status + '" role="progressbar" aria-label="' +
    esc(row.title) + '学习进度，' + statusMeta[row.status].label + '" ' +
    'aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + row.percent + '">' +
    '<i class="' + row.status + '" style="width:' + row.percent + '%"></i></div>' +
    '<div class="profile-value"><span class="profile-label">学习进度</span>' +
    '<b>' + row.done + '</b><span>/ ' + row.total + '</span></div></div></article>'
  ).join('')
  return '<div class="profile-summary"><strong>已完成 ' + done + ' 项初测</strong>' +
    '<span>共 ' + total + ' 项 · 完成初测后计入进度</span></div>' +
    '<div class="profile-chart" id="profile-chart" aria-label="章节学习进度">' + topics + '</div>' +
    '<button class="profile-entry" data-coach="open">' +
    (done ? '继续训练' : '开始初测') + '</button>'
}

export function chapterProgressGuide() {
  const types = {
    passed:'复测题', consolidate:'初测、变式题', weak:'答错的题', untested:'未作答的题'
  }
  const rows = Object.entries(statusMeta).map(([status,meta]) =>
    '<div class="status-guide-row"><span>' + types[status] + '</span>' +
    '<span><i class="status-dot ' + status + '"></i>' + meta.label + '</span>' +
    '<span>' + meta.color + '</span></div>'
  ).join('')
  return '<div class="status-guide"><div class="status-guide-head">' +
    '<span>类型</span><span>状态</span><span>颜色</span></div>' + rows + '</div>'
}
