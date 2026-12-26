// 将单个知识点（或综合归纳组）整理成运行时上下文，供“知识点 AI 详解”SKILL 使用。
// 这里只读取项目内已校验的知识库字段，不拼接 HTML，也不访问网络。
const DEFAULT_SUBJECT = '离散数学'

function text(value) {
  return String(value ?? '').trim()
}

function clean(value) {
  return text(value)
    .replace(/<\/?knowledge_point_context>/gi, '')
    .replace(/\s+/g, ' ')
}

function subjectOf(db) {
  return clean(db?.subject) || DEFAULT_SUBJECT
}

function relationText(edges) {
  if (!Array.isArray(edges)) return ''
  return '{' + edges
    .filter(edge => Array.isArray(edge) && edge.length >= 2)
    .map(edge => '(' + edge[0] + ',' + edge[1] + ')')
    .join(',') + '}'
}

function exampleContext(db, id) {
  const example = db?.examples?.get?.(id)
  if (!example) return null
  return {
    graphRule: clean(example.graphRule),
    matrixRule: clean(example.matrixRule),
    positive: {
      relation: relationText(example.positive?.edges),
      reason: clean(example.positive?.reason)
    },
    negative: {
      relation: relationText(example.negative?.edges),
      reason: clean(example.negative?.reason)
    }
  }
}

function topicIntro(topic) {
  return {
    id: topic.id,
    title: clean(topic.title),
    definition: clean(topic.definition),
    formula: clean(topic.formula),
    explanation: clean(topic.explanation),
    example: clean(topic.example),
    pitfall: clean(topic.pitfall)
  }
}

function pairSide(db, id, note) {
  const topic = db.byId.get(id)
  if (!topic) return null
  return {
    ...topicIntro(topic),
    note: clean(note)
  }
}

function buildSummaryContext(db, group, subject, chapter) {
  const members = group.members
    .map(id => db.byId.get(id))
    .filter(Boolean)
    .map(topic => ({
      ...topicIntro(topic),
      relationExample: exampleContext(db, topic.id)
    }))
  return {
    kind: 'summary',
    id: group.id,
    title: clean(group.title),
    subject,
    chapterId: group.chapter,
    chapterName: clean(chapter?.name),
    tip: clean(group.tip),
    members,
    quickPrompts: ['这些概念怎么区分？', '举几个例子', '哪里最容易混？']
  }
}

function buildTopicContextData(db, topic, subject, chapter) {
  const pair = topic.pairId ? db.links?.get?.(topic.pairId) : null
  let comparison = pair ? {
    id: pair.id,
    left: pairSide(db, pair.left, pair.leftNote),
    right: pairSide(db, pair.right, pair.rightNote),
    tip: clean(pair.tip)
  } : null
  if (comparison && (!comparison.left || !comparison.right)) {
    // 正常目录校验会拦住残缺配对；这里保守降级，避免把不完整对比送进提示词。
    comparison = null
  }
  const summaries = [...(db.summaries?.values?.() ?? [])]
    .filter(group => group.chapter === topic.chapter && group.members.includes(topic.id))
    .map(group => ({
      id: group.id,
      title: clean(group.title),
      tip: clean(group.tip),
      members: group.members
        .map(id => db.byId.get(id))
        .filter(Boolean)
        .map(member => ({
          id: member.id,
          title: clean(member.title),
          definition: clean(member.definition),
          pitfall: clean(member.pitfall)
        }))
    }))

  const quickPrompts = ['怎么理解？', '举个例子']
  if (comparison) {
    const other = comparison.left.id === topic.id ? comparison.right.title : comparison.left.title
    if (other) quickPrompts.push('和' + other + '有什么区别？')
  } else if (summaries.length) {
    quickPrompts.push('和相近概念怎么区分？')
  }
  quickPrompts.push('哪里容易错？')

  return {
    kind: 'topic',
    id: topic.id,
    title: clean(topic.title),
    subject,
    chapterId: topic.chapter,
    chapterName: clean(chapter?.name),
    topic: topicIntro(topic),
    comparison,
    summaries,
    relationExample: exampleContext(db, topic.id),
    quickPrompts
  }
}

export function buildTopicContext(db, id) {
  if (!db || typeof id !== 'string' || !id) return null
  const group = db.summaries?.get?.(id)
  if (group) {
    const chapter = db.groups?.get?.(group.chapter)
    return buildSummaryContext(db, group, subjectOf(db), chapter)
  }
  const topic = db.byId?.get?.(id)
  if (!topic) return null
  const chapter = db.groups?.get?.(topic.chapter)
  return buildTopicContextData(db, topic, subjectOf(db), chapter)
}

function appendTopicIntro(lines, intro) {
  lines.push('标题：' + clean(intro.title))
  lines.push('定义：' + clean(intro.definition))
  lines.push('公式/图注：' + clean(intro.formula))
  lines.push('理解思路：' + clean(intro.explanation))
  lines.push('例子：' + clean(intro.example))
  lines.push('易错点：' + clean(intro.pitfall))
}

function appendRelationExample(lines, example) {
  if (!example) return
  lines.push('图上判断：' + clean(example.graphRule))
  lines.push('矩阵判断：' + clean(example.matrixRule))
  lines.push('正例 R = ' + clean(example.positive.relation) + '：' + clean(example.positive.reason))
  lines.push('反例 R = ' + clean(example.negative.relation) + '：' + clean(example.negative.reason))
}

export function formatTopicContext(context, { mode = '单个知识点 AI 详解' } = {}) {
  if (!context || typeof context !== 'object') return ''
  const lines = [
    '<knowledge_point_context>',
    '模式：' + clean(mode || '单个知识点 AI 详解'),
    '科目：' + clean(context.subject),
    '章节：' + clean(context.chapterName)
  ]

  if (context.kind === 'summary') {
    lines.push('当前内容：综合归纳「' + clean(context.title) + '」')
    lines.push('记忆规律：' + clean(context.tip))
    lines.push('', '## 组内知识点（也是可对比、易混淆范围）')
    for (const member of context.members || []) {
      lines.push('- ' + clean(member.title) + '（ID: ' + clean(member.id) + '）')
      lines.push('  定义：' + clean(member.definition))
      lines.push('  公式/图注：' + clean(member.formula))
      lines.push('  理解思路：' + clean(member.explanation))
      lines.push('  例子：' + clean(member.example))
      lines.push('  易错点：' + clean(member.pitfall))
      if (member.relationExample) {
        lines.push('  图上判断：' + clean(member.relationExample.graphRule))
        lines.push('  矩阵判断：' + clean(member.relationExample.matrixRule))
        lines.push('  正例 R = ' + clean(member.relationExample.positive.relation) + '：' + clean(member.relationExample.positive.reason))
        lines.push('  反例 R = ' + clean(member.relationExample.negative.relation) + '：' + clean(member.relationExample.negative.reason))
      }
    }
  } else {
    const topic = context.topic || {}
    lines.push('当前知识点：' + clean(context.title) + '（ID: ' + clean(context.id) + '）')
    lines.push('', '## 当前知识点介绍')
    appendTopicIntro(lines, topic)
    if (context.relationExample) {
      lines.push('', '## 关系示例补充（底集合 A = {1,2,3}）')
      appendRelationExample(lines, context.relationExample)
    }
    if (context.comparison) {
      const pair = context.comparison
      lines.push('', '## 直接对比与易混淆概念')
      lines.push('对比组：' + clean(pair.left?.title) + ' 与 ' + clean(pair.right?.title))
      for (const [label, side] of [['左项', pair.left], ['右项', pair.right]]) {
        if (!side) continue
        lines.push('- ' + label + '：' + clean(side.title))
        lines.push('  对比说明：' + clean(side.note))
        lines.push('  定义：' + clean(side.definition))
        lines.push('  公式/图注：' + clean(side.formula))
        lines.push('  例子：' + clean(side.example))
        lines.push('  易错点：' + clean(side.pitfall))
      }
      lines.push('一句话辨析：' + clean(pair.tip))
    }
    if (context.summaries?.length) {
      lines.push('', '## 所属综合归纳')
      for (const group of context.summaries) {
        lines.push('- 「' + clean(group.title) + '」：' + clean(group.tip))
        for (const member of group.members || []) {
          lines.push('  · ' + clean(member.title) + '：' + clean(member.definition) + '；易错点：' + clean(member.pitfall))
        }
      }
    }
  }

  lines.push(
    '',
    '## 回答边界（必须遵守）',
    '- 只围绕当前' + (context.kind === 'summary' ? '归纳组内的概念' : '知识点「' + clean(context.title) + '」') +
      '及上述对比、易混淆和归纳内容回答。',
    '- 所有内容不得超出科目“' + clean(context.subject) + '”；其他科目、无关知识点或范围外话题直接说明超出范围，不继续作答。',
    '- 不编造资料中没有的真题、教材页码、考试年份或考频；资料不足时明确说明，不要猜测。',
    '</knowledge_point_context>'
  )
  return lines.join('\n')
}
