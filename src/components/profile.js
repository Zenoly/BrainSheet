import { escapeHtml as esc } from '#app/components/html'

const round = value => Number(value.toFixed(1))

function abilityNote(row) {
  const completed = ['initial','variant','retest'].map(stage => row?.[stage])
    .filter(result => result?.submittedAt != null && Number.isFinite(result.score))
  if (!completed.length) return '完成初测后生成能力值，未参加的阶段不计分。'
  if (completed.length === 1) {
    return '能力值当前等于唯一已完成阶段的成绩 ' + completed[0].score + ' 分，未参加的阶段不计入。'
  }
  const scores = completed.map(result => result.score)
  return '能力值按已完成阶段成绩取平均：（' + scores.join(' + ') + '）÷ ' +
    completed.length + ' = ' + round(row.score) + '。未参加的阶段不计入。'
}

// 每个考点仅占一行：名称、能力值进度条、分数和计算说明。
export function learningProfile(db, profile) {
  const rows = Array.isArray(profile?.rows) ? profile.rows : []
  const completed = rows.filter(row => row.initial?.submittedAt != null).length
  const ready = profile?.initialComplete === true
  const topics = rows.map(row => {
    const title = db.byId.get(row.topicId)?.title ?? row.topicId
    const score = Number.isFinite(row.score) ? row.score : null
    const value = score === null ? 0 : Math.max(0,Math.min(100,score))
    return '<article class="profile-topic" data-topic="' + esc(row.topicId) + '">' +
      '<div class="profile-line"><strong class="profile-name">' + esc(title) + '</strong>' +
      '<div class="profile-track" role="progressbar" aria-label="' + esc(title) + '掌握度" ' +
      'aria-valuemin="0" aria-valuemax="100"' +
      (score === null ? '' : ' aria-valuenow="' + value + '"') + '>' +
      '<i style="width:' + value + '%"></i></div>' +
      '<div class="profile-value"><span class="profile-label">能力值</span>' +
      (score === null ? '<b>待测</b>' : '<b>' + round(score) + '</b><span>/ 100</span>') +
      '<details class="profile-info"><summary aria-label="能力值计算说明">ⓘ</summary>' +
      '<p>' + esc(abilityNote(row)) + '</p></details></div></div></article>'
  }).join('')
  return '<div class="profile-summary"><strong>' +
    (ready ? '初测已完成' : '完成初测后生成能力图') + '</strong>' +
    '<span>已完成 ' + completed + ' 项初测' +
    (ready ? '，复测后更新能力值' : '，共 3 项') + '</span></div>' +
    '<div class="profile-chart" aria-label="知识点掌握能力图">' + topics + '</div>' +
    '<button class="profile-entry" data-coach="open">' +
    (ready ? '继续训练' : '开始初测') + '</button>'
}
