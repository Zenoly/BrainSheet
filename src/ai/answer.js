import { classify } from '#app/ai/classifier'
import { verify } from '#app/ai/relations'

const reply = (kind, message) => ({ kind, message })
const outside = '卡片没有足够依据回答这个问题。可以问定义、判断方法、例子或易错点。'

export function answer(db, topicId, input) {
  const course = db.courseById?.get(topicId)
  const t = course ?? db.entries.get(topicId)
  const group = db.summaries.get(topicId)
  const q = String(input ?? '').trim()
  if (!t) return reply('invalid','找不到该考点，请重新选择。')
  if (!q) return reply('invalid','请先输入问题，或选择下方的提问方式。')
  if (q.length > 100) return reply('invalid','请将问题缩短至 100 字以内。')
  if (group && /[{（(〈<]/.test(q)) return reply('invalid','请打开具体性质的知识卡后再检验关系。')
  if (t.check && /[{（(〈<]/.test(q)) return verify(t.check, q)
  if (t.check === 'antisymmetry' && q.includes('不对称') && q.includes('反对称')) {
    return reply('pitfall','反对称不等于不对称。恒等关系只有自环，既满足对称性，又满足反对称性。')
  }
  const pair = db.links.get(t.pairId)
  // 先匹配长词，避免将“反对称性”拆作“对称性”。
  let clean = q
  const mentioned = []
  for (const item of [...db.byId.values()].sort((a,b) => b.title.length-a.title.length)) {
    if (!clean.includes(item.title)) continue
    if (!course && item !== t && !group?.members.includes(item.id) && item.id !== pair?.left && item.id !== pair?.right) {
      return reply('unknown','问题涉及其他考点，请切换到对应卡片后再问。')
    }
    mentioned.push(item.id)
    clean = clean.replaceAll(item.title, '')
  }
  if (clean.replace(/[吗呢啊的？?\s]/g,'').length > 30 ||
    /天气|股票|预测|押题|考试时间|多少分|几分|真题|价格|新闻|代码|今天|明天|考过|概率|考频|考几次|[0-9]/.test(q)) {
    return reply('unknown', outside)
  }

  let intent = mentioned.length === 2 ? 'compare' : classify(clean)
  if (group) {
    if (mentioned.length === 1) return answer(db,mentioned[0],q)
    if (intent === 'unknown') return reply('unknown',outside)
    const ids = mentioned.length ? mentioned : group.members
    const lines = ids.map(id => {
      const topic = db.byId.get(id)
      const field = {example:'example',pitfall:'pitfall',definition:'definition'}[intent]
      return topic.title+'　'+(field ? topic[field] : db.examples.get(id).graphRule)
    })
    return reply(intent,['依据《'+group.title+'》',group.tip,'',...lines].join('\n'))
  }
  if (intent === 'unknown' && mentioned[0] === t.id) intent = 'definition'
  if (intent === 'compare') {
    if (db.comparisons?.[topicId]) return reply(intent,db.comparisons[topicId])
    if (!pair || ![pair.left,pair.right].includes(t.id)) {
      return reply('unknown','本卡没有直接配对的辨析资料。' + t.pitfall)
    }
    const left = db.byId.get(pair.left).title
    const right = db.byId.get(pair.right).title
    return reply(intent, ['概念辨析　'+left+'与'+right, left+'　'+pair.leftNote,
      right+'　'+pair.rightNote, '', pair.tip].join('\n'))
  }
  const ref = '依据《' + t.title + '》'
  const messages = {
    example: ref+'的例子\n'+t.example+'\n\n'+t.explanation,
    pitfall: ref+'的易错点\n'+t.pitfall+'\n\n'+t.example,
    method: ref+'的判断思路\n'+t.explanation+'\n\n'+t.example,
    definition: ref+'的定义\n'+t.definition+'\n\n'+t.formula+'\n'+t.explanation,
    unknown: '未识别到卡片能解答的问题。请补充想了解的内容，例如“怎么判断”或“举个例子”。'
  }
  return reply(intent, messages[intent])
}
