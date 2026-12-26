// JSON 只在构建与测试时由 Node 读取。浏览器和 Node 共用同一组校验与索引。
function ensure(condition, message) {
  if (!condition) throw new Error('知识库校验失败：' + message)
}

function unique(items, label) {
  const map = new Map()
  for (const item of items) {
    ensure(/^[a-z][a-z0-9-]*$/.test(item.id ?? ''), label + ' ID 无效')
    ensure(!map.has(item.id), label + '重复 ' + item.id)
    map.set(item.id, item)
  }
  return map
}

export function createCatalog(data) {
  const { chapters, topics, pairs, opening, defaultPair, frequency } = data
  const byId = unique(topics, '考点')
  const groups = unique(chapters, '章节')
  const links = unique(pairs, '辨析')
  const legacy = new Map()
  const { counts, years } = frequency
  ensure(frequency.isMock === true, '此版本只支持明确标注的模拟数据')
  ensure(years.length === 5 && years.every((y, i) => Number.isInteger(y) &&
    (!i || y > years[i - 1])), '年份须为五个递增整数')
  ensure(Object.keys(counts).every(id => byId.has(id)), '考频包含未知考点')
  ensure(new Set(topics.map(t => t.title)).size === topics.length, '考点重名')
  ensure(links.has(defaultPair), '默认辨析无效')
  ensure(opening.length === 6 && new Set(opening).size === 6 &&
    opening.every(id => byId.has(id)), '首屏须为六个不同的有效考点')
  for (const t of topics) {
    ensure(groups.has(t.chapter), t.id + ' 所属章节缺失')
    for (const key of ['title','definition','formula','explanation','example','pitfall','diagram']) {
      ensure(typeof t[key] === 'string' && t[key].trim(), t.id + ' 缺少 ' + key)
    }
    if (t.legacyId != null) {
      ensure(Number.isInteger(t.legacyId) && t.legacyId >= 0 && !legacy.has(t.legacyId),
        t.id + ' 旧版编号重复或无效')
      legacy.set(t.legacyId, t.id)
    }
    ensure(t.pairId === null || links.get(t.pairId)?.chapter === t.chapter, t.id + ' 辨析关联错误')
    ensure(t.check === null || ['symmetry','antisymmetry','transitivity'].includes(t.check),
      t.id + ' 未知的检验类型')
    const values = counts[t.id]
    ensure(Array.isArray(values) && values.length === years.length &&
      values.every(v => Number.isInteger(v) && v >= 0 && v <= 3), t.id + ' 考频数据无效')
  }
  for (const p of pairs) {
    ensure(p.left !== p.right && [p.left,p.right].every(id => byId.has(id) &&
      byId.get(id).chapter === p.chapter && byId.get(id).pairId === p.id), p.id + ' 配对无效')
    ensure([p.leftNote,p.rightNote,p.tip].every(s => typeof s === 'string' && s.trim()), p.id + ' 缺少辨析内容')
  }
  for (const ch of chapters) {
    ensure(ch.name && pairs.some(p => p.chapter === ch.id), ch.id + ' 缺少名称或辨析')
  }
  const ids = [...new Set([...opening, ...byId.keys()])]
  const total = t => counts[t.id].reduce((a,b) => a + b, 0)
  const rank = [...topics].sort((a,b) => total(b)-total(a) ||
    (a.legacyId ?? Infinity)-(b.legacyId ?? Infinity) || a.id.localeCompare(b.id))
  return {
    ...data, ids, byId, groups, links, legacy,
    heatRows: chapter => chapter ? topics.filter(t => t.chapter === chapter) : rank.slice(0,8),
    pairsFor: chapter => pairs.filter(p => !chapter || p.chapter === chapter)
  }
}
