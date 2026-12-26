import { escapeHtml as esc } from '#app/components/html'

const chapters = [
  { id:'graph-basics', title:'图论基础', total:43, topics:[] },
  { id:'algebra', title:'代数系统', total:47, topics:[] },
  { id:'propositional', title:'命题逻辑', total:165, topics:[] },
  { id:'relations', title:'集合与关系', total:181,
    topics:['symmetry','antisymmetry','transitivity'] },
  { id:'trees', title:'树与平面图', total:64, topics:[] },
  { id:'combinatorics', title:'排列组合', total:138, topics:[] },
  { id:'predicate', title:'谓词逻辑', total:57, topics:[] },
  { id:'recurrence', title:'母函数与递推', total:37, topics:[] },
  { id:'inclusion', title:'容斥与计数', total:16, topics:[] }
]

const statusMeta = {
  passed:{ label:'独立通过', color:'绿色' },
  consolidate:{ label:'待巩固', color:'黄色' },
  weak:{ label:'重点突破', color:'红色' },
  untested:{ label:'尚未测试', color:'灰色' }
}
const round = value => Number(value.toFixed(1))

function topicStatus(row) {
  const submitted = ['initial','variant','retest']
    .map(stage => ({ stage, result:row?.[stage] }))
    .filter(item => item.result?.submittedAt != null)
  if (!submitted.length) return 'untested'
  const { stage,result } = submitted.at(-1)
  if (stage === 'retest' && result.correct && result.maxHint === 0) return 'passed'
  return result.correct ? 'consolidate' : 'weak'
}

function chapterStatus(rows) {
  const states = rows.map(topicStatus).filter(status => status !== 'untested')
  if (!states.length) return 'untested'
  if (states.includes('weak')) return 'weak'
  if (states.includes('consolidate')) return 'consolidate'
  return 'passed'
}

function chapterRows(profile) {
  const profileRows = new Map((profile?.rows ?? []).map(row => [row.topicId,row]))
  return chapters.map(chapter => {
    const rows = chapter.topics.map(id => profileRows.get(id)).filter(Boolean)
    const done = rows.filter(row => row.initial?.submittedAt != null).length
    return {
      ...chapter, done,
      percent:round(done / chapter.total * 100),
      status:chapterStatus(rows)
    }
  })
}

// 章节总量来自产品章节表；完成量仍只统计真实初测记录。
export function chapterProgress(db, profile, limit = 9) {
  const rows = chapterRows(profile)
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
  const rows = Object.entries(statusMeta).map(([status,meta]) =>
    '<div class="status-guide-row"><span><i class="status-dot ' + status + '"></i>' +
    meta.label + '</span><span>' + meta.color + '</span><strong>' +
    ({ passed:'独立复测正确', consolidate:'初测正确或提示后正确',
      weak:'当前存在尚未解决的错误', untested:'无有效作答记录' })[status] +
    '</strong></div>'
  ).join('')
  return '<div class="status-guide"><div class="status-guide-head">' +
    '<span>状态</span><span>颜色</span><span>判定条件</span></div>' + rows + '</div>'
}
