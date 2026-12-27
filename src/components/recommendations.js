import { escapeHtml as esc } from '#app/components/html'

const actions = { review:'到期复习', variant:'做变式', practice:'去训练' }
const round = value => Math.round(value * 10) / 10

function meta(entry) {
  const parts = [entry.total === null ? '考频未知' : '五年模拟 ' + entry.total + ' 题']
  if (!entry.row) {
    parts.push('暂未开放训练')
    return parts.join(' · ')
  }
  parts.push(entry.score === null ? '待测' : '训练得分 ' + round(entry.score))
  if (entry.priority !== null) parts.push('优先级 ' + entry.priority.toFixed(1))
  return parts.join(' · ')
}

// 训练点来自 E 的 rows，其余考点保留为暂未开放。列表只读，不写状态。
export function pendingPanel(db, result, profile, limit = 3) {
  const rows = new Map((result?.rows ?? []).map(row => [row.topicId,row]))
  const totals = new Map(Object.entries(db.frequency?.counts ?? {}).map(([topicId,values]) => [
    topicId, values.reduce((sum,count) => sum + count,0)
  ]))
  const scores = new Map((profile?.rows ?? []).map(row => [row.topicId,
    Number.isFinite(row?.score) ? row.score : null]))
  const items = result?.items ?? []
  const optional = result?.optional ?? []
  const ranked = new Map(items.map((item,index) => [item.topicId,index]))
  const optionalRank = new Map(optional.map((item,index) => [item.topicId,index]))
  const position = new Map(db.topics.map((topic,index) => [topic.id,index]))
  const entries = db.topics.map(topic => {
    const row = rows.get(topic.id) ?? null
    const item = items.find(candidate => candidate.topicId === topic.id) ??
      optional.find(candidate => candidate.topicId === topic.id) ?? null
    return {
      topicId:topic.id, title:topic.title, row, item,
      total:row?.total ?? totals.get(topic.id) ?? null, priority:row?.priority ?? null,
      score:scores.get(topic.id) ?? null
    }
  })
  const group = entry => ranked.has(entry.topicId) ? 0
    : optionalRank.has(entry.topicId) ? 1
      : entry.row && entry.priority !== null ? 2
        : entry.row ? 3 : 4
  entries.sort((a,b) => {
    const byGroup = group(a) - group(b)
    if (byGroup) return byGroup
    if (group(a) === 2 && a.priority !== b.priority) {
      if (a.priority === null) return 1
      if (b.priority === null) return -1
      return b.priority - a.priority
    }
    const left = ranked.get(a.topicId) ?? optionalRank.get(a.topicId)
    const right = ranked.get(b.topicId) ?? optionalRank.get(b.topicId)
    if (left !== undefined && right !== undefined && left !== right) return left - right
    const weight = (b.total ?? -1) - (a.total ?? -1)
    if (weight) return weight
    return position.get(a.topicId) - position.get(b.topicId)
  })
  const list = entries.slice(0,limit).map((entry,index) => {
    const reason = entry.item?.reason ?? null
    const target = entry.item
      ? 'data-coach="question" data-value="' + esc(entry.item.questionId) + '" data-open-coach="1"'
      : 'data-open="' + esc(entry.topicId) + '"'
    const action = entry.item ? (actions[entry.item.stage] ?? '去训练')
      : entry.row ? '看考点' : '暂未开放'
    const locked = entry.row ? '' : ' is-locked'
    return '<button class="recommend-item' + locked + '" ' + target +
      (reason ? ' title="' + esc(reason) + '"' : '') + '>' +
      '<span class="recommend-rank">' + (index + 1) + '</span>' +
      '<span class="recommend-copy"><strong>' + esc(entry.title) + '</strong>' +
      '<small>' + esc(meta(entry)) + '</small></span>' +
      '<span class="recommend-action">' + action + '</span></button>'
  })
  return '<div class="recommend-list">' + list.join('') + '</div>' +
    '<p class="recommend-note">优先到期复习与变式，再参考训练得分和五年模拟考频</p>'
}
