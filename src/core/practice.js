import { ProgressError, RETEST_DELAY } from '#app/core/attempts'

// 服务端和离线页使用相同规则。题面与已解锁的提示、解析分开返回。
export function questionView(q) {
  const { id, module, syllabusId, syllabusTitle, type, stem, options, topicIds, origin } = q
  const blanks = q.answer.mode === 'integers' ? q.answer.value.split(',').length : 0
  return { id, module, syllabusId, syllabusTitle, type, stem, options, topicIds, origin, blanks, trial:q.trial === true }
}

export function gradePractice(q, raw, level = 0) {
  const invalid = message => { throw new ProgressError(400,message) }
  if (typeof raw !== 'string' || raw.length > 200 || !raw.trim()) invalid('请先作答，限 200 字符')
  const { value, mode } = q.answer
  let input = raw.normalize('NFKC').trim()
  const feedback = []
  const { wrong, missing, fallback } = q.feedback
  if (mode === 'integers') {
    const parts = input.split(/\s*[,、;]\s*|\s+/)
    const expected = value.split(',')
    if (parts.length !== expected.length || !parts.every(p => /^\d+$/.test(p))) {
      invalid('请依次填写 '+expected.length+' 个非负整数，多空用逗号隔开')
    }
    const values = parts.map(p => p.replace(/^0+(?=\d)/,''))
    input = values.join(',')
    if (input !== value) {
      if (parts.length > 1) feedback.push(values.flatMap((v,i) => v !== expected[i] ? ['第 '+(i+1)+' 空'] : []).join('、')+'需要检查。')
      feedback.push(wrong[input] || '检查这一步：'+fallback)
    }
  } else {
    const ids = [...input.toUpperCase()].sort()
    if (ids.length !== new Set(ids).size || (q.type !== '多选' && ids.length !== 1) ||
        ids.some(id => !q.options.some(o => o.id === id))) invalid('选项无效')
    input = ids.join('')
    for (const id of ids) if (!value.includes(id)) feedback.push('选了 '+id+'。'+wrong[id])
    if (q.type === '多选') for (const id of value) if (!ids.includes(id)) feedback.push('漏选了 '+id+'。'+missing[id])
  }
  const right = input === value
  return { input, right, score:right ? 100 - 20*level : 0, message:feedback.join('\n') }
}

export function advance(q, previous, body, now) {
  const old = previous || { revision:0, level:0 }
  if (!body || !['hint','submit','skip','retry'].includes(body.action) ||
      Object.keys(body).some(k => !['revision','action','input'].includes(k))) {
    throw new ProgressError(400,'无效的练习操作')
  }
  if (body.revision !== old.revision) throw new ProgressError(409,'进度已更新，请刷新页面')
  const next = { ...old, revision:old.revision+1 }
  if (body.action === 'retry') {
    if (!old.result) throw new ProgressError(409,'请先提交作答')
    return { ...next, level:0, result:null }
  }
  if (old.result) throw new ProgressError(409,'本轮已提交，请先重做')
  if (body.action === 'hint') {
    if (old.level >= 4) throw new ProgressError(409,'已展开全部提示')
    return { ...next, level:old.level+1 }
  }
  const result = body.action === 'skip'
    ? { input:'', skipped:true, right:false, score:0, message:'请对照解析复习。' }
    : gradePractice(q,body.input,old.level)
  next.result = result
  // 只使用已保存的作答时间和提示等级划分阶段，旧记录不倒推缺失的历史。
  const last = old.lastSubmittedAt ?? old.first?.submittedAt
  const phase = result.skipped ? 'skip'
    : last != null && now-last < RETEST_DELAY ? 'repair'
    : old.level ? 'assisted' : last == null ? 'independent' : 'retest'
  next.lastSubmittedAt = now
  next.result.phase = phase
  if (!result.skipped) {
    const prior = old.phases?.[phase]
    next.phases = { ...old.phases, [phase]:{
      attempts:(prior?.attempts ?? 0)+1, correct:(prior?.correct ?? 0)+Number(result.right),
      submittedAt:now, level:old.level
    } }
  }
  next.first ??= { score:result.score, level:old.level, right:result.right, submittedAt:now }
  next.due = result.right && !old.level ? null : now+RETEST_DELAY
  return next
}

export function progressView(q, record) {
  return { ...record, hints:q.hints.slice(0,record.level).map(h => h.text),
    solution:record.result ? q.solution : undefined }
}

export function mastery(items, records) {
  const scores = items.map(q => records[q.id]?.first?.score).filter(Number.isFinite)
  return { count:scores.length, mean:scores.length ? Math.round(10*scores.reduce((a,b) => a+b,0)/scores.length)/10 : null }
}

// 题目可关联多张知识卡。每张卡按关联题汇总，训练总分仍按题去重。
export function practiceOverview(items, records, frequency, now) {
  const groups = new Map()
  for (const q of items) for (const id of q.topicIds) {
    if (!groups.has(id)) groups.set(id,[])
    groups.get(id).push(q)
  }
  const counts = Object.entries(frequency.counts).map(([id,a]) => [id,a.reduce((s,n)=>s+n,0)])
  const max = Math.max(1,...counts.map(([,n])=>n))
  const rows = [], candidates = []
  for (const [topicId,total] of counts) {
    const group = groups.get(topicId)
    if (!group) continue
    const score = mastery(group,records).mean
    const priority = 100*total/max*(1-(score ?? 0)/100)
    rows.push({ topicId,total,score,priority })
    const due = group.find(q => records[q.id]?.due != null && records[q.id].due <= now)
    const q = due || group.find(q => !records[q.id]?.first) || group.find(q => records[q.id]?.due)
    if (q) candidates.push({topicId,questionId:q.id,priority,stage:due?'review':'practice'})
  }
  candidates.sort((a,b) => Number(b.stage==='review')-Number(a.stage==='review') || b.priority-a.priority)
  return { rows,items:candidates }
}

export function practiceClient(offline) {
  const key = 'brainsheet-practice-v1'
  const read = () => JSON.parse(localStorage.getItem(key) || '{}')
  async function api(path, options) {
    const response = await fetch('/api/practice'+path,options)
    const value = await response.json()
    if (!response.ok) throw new ProgressError(response.status,value.error)
    return value
  }
  return {
    async load() {
      if (!offline) return api('')
      const records = read()
      return { items:offline.map(questionView), records:Object.fromEntries(offline.filter(q => records[q.id])
        .map(q => [q.id,progressView(q,records[q.id])])) }
    },
    async save(id,body) {
      if (!offline) return api('/'+encodeURIComponent(id),{
        method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)
      })
      const records = read()
      const q = offline.find(x => x.id === id)
      records[id] = advance(q,records[id],body,Date.now())
      localStorage.setItem(key,JSON.stringify(records))
      return progressView(q,records[id])
    }
  }
}
