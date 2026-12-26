import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { loadData } from '../scripts/data.mjs'
import { createCatalog } from '#app/content/catalog'
import { buildTopicContext, formatTopicContext } from '#app/ai/topic-context'
import { createSkillEngine, normalizeSkillManifest } from '#app/ai/skills'
import { createAgent } from '#app/ai/agent'
import { renderAgentBase, renderAgentContext, renderAgentEmpty } from '#app/components/ai'
import { details } from '#app/components/dialog'
import { buildPage } from '../scripts/build.mjs'

const db = createCatalog(loadData())
const encoder = new TextEncoder()

function streamResponse(chunks) {
  const body = new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk))
      controller.close()
    }
  })
  return new Response(body, { status: 200, headers: { 'Content-Type': 'text/event-stream' } })
}

function jsonResponse(data) {
  return new Response(JSON.stringify(data), {
    status: 200,
    headers: { 'Content-Type': 'application/json' }
  })
}

test('基线清单包含知识点 AI 详解 Skill，并随构建嵌入离线页面', () => {
  const baseline = JSON.parse(readFileSync(new URL('../data/skills.json', import.meta.url), 'utf8'))
  const manifest = normalizeSkillManifest(baseline)
  const skill = manifest.skills.find(item => item.id === 'knowledge-point-explainer')
  assert.ok(skill, '缺少 knowledge-point-explainer Skill')
  assert.equal(skill.name, '知识点 AI 详解')
  for (const phrase of ['当前知识点上下文', '不得超出', '简洁易懂', '适当', '对比', '易混淆', '范围外']) {
    assert.ok(skill.instructions.includes(phrase), '技能说明缺少：' + phrase)
  }
  assert.match(skill.instructions, /150～350 字/)
  assert.match(skill.instructions, /不要编造/)

  const html = buildPage()
  assert.match(html, /knowledge-point-explainer/)
  const { imports } = JSON.parse(html.match(/type="importmap">([^<]+)/)[1])
  assert.ok(imports['#app/ai/topic-context'], '未打包 topic-context 模块')
})

test('单个知识点上下文只包含科目、章节、知识点介绍、直接对比和所属归纳', () => {
  const context = buildTopicContext(db, 'antisymmetry')
  assert.ok(context)
  assert.equal(context.kind, 'topic')
  assert.equal(context.subject, '离散数学')
  assert.equal(context.chapterName, '二元关系')
  assert.equal(context.title, '反对称性')
  assert.equal(context.topic.definition, db.byId.get('antisymmetry').definition)
  assert.equal(context.topic.pitfall, db.byId.get('antisymmetry').pitfall)
  assert.equal(context.comparison.left.title, '对称性')
  assert.equal(context.comparison.right.title, '反对称性')
  assert.match(context.comparison.tip, /恒等关系/)
  assert.ok(context.summaries.some(group => group.title === '五种关系性质对比'))
  assert.ok(context.relationExample.positive.relation.startsWith('{'))
  assert.ok(context.quickPrompts.includes('和对称性有什么区别？'))

  const prompt = formatTopicContext(context)
  assert.match(prompt, /^<knowledge_point_context>/)
  assert.match(prompt, /科目：离散数学/)
  assert.match(prompt, /章节：二元关系/)
  assert.match(prompt, /当前知识点：反对称性/)
  assert.match(prompt, /## 当前知识点介绍/)
  assert.match(prompt, /定义：/)
  assert.match(prompt, /直接对比与易混淆概念/)
  assert.match(prompt, /一句话辨析：/)
  assert.match(prompt, /所属综合归纳/)
  assert.match(prompt, /回答边界（必须遵守）/)
  assert.match(prompt, /不得超出科目“离散数学”/)
  assert.ok(!prompt.includes('欧拉回路'), '上下文混入了无关章节知识点')
  assert.ok(!prompt.includes('逆命题'), '上下文混入了其他章节知识点')

  const summary = buildTopicContext(db, 'relation-properties')
  assert.ok(summary)
  assert.equal(summary.kind, 'summary')
  assert.equal(summary.title, '五种关系性质对比')
  assert.equal(summary.members.length, 5)
  const summaryPrompt = formatTopicContext(summary)
  assert.match(summaryPrompt, /当前内容：综合归纳「五种关系性质对比」/)
  assert.match(summaryPrompt, /自反性/)
  assert.match(summaryPrompt, /反自反性/)
  assert.match(summaryPrompt, /不得超出科目“离散数学”/)

  assert.equal(buildTopicContext(db, 'missing-topic'), null)
  assert.equal(formatTopicContext(null), '')
})

test('Agent 在单点详解模式下注入上下文，切回通用助手不携带上下文', async () => {
  const providerCalls = []
  let cdnLoads = 0
  const fetchImpl = async (url, init = {}) => {
    const target = String(url)
    if (target === 'https://cdn.test/skills.json') {
      cdnLoads++
      return jsonResponse({
        version: 'cdn-' + cdnLoads,
        skills: [{
          id: 'knowledge-point-explainer',
          name: '知识点 AI 详解',
          instructions: 'TOPIC_SKILL_RULE 只围绕当前知识点及所属科目作答'
        }]
      })
    }
    if (target === 'https://api.openai.com/v1/chat/completions') {
      providerCalls.push(JSON.parse(init.body))
      return streamResponse([
        'data: {"choices":[{"delta":{"content":"一句话解释"}}]}\n\n',
        'data: [DONE]\n\n'
      ])
    }
    throw new Error('unexpected request ' + target)
  }
  const skillEngine = createSkillEngine({
    cdnUrl: 'https://cdn.test/skills.json',
    fallback: {
      version: 'fallback',
      skills: [{ id: 'knowledge-point-explainer', name: '知识点 AI 详解', instructions: 'TOPIC_SKILL_RULE' }]
    },
    fetchImpl,
    ttlMs: 0
  })
  const record = {
    provider: 'openai',
    apiKey: 'sk-topic-secret',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-test'
  }
  const agent = createAgent({
    keyStore: { get: async id => id === 'openai' ? record : null },
    skillEngine,
    fetchImpl
  })
  const context = formatTopicContext(buildTopicContext(db, 'antisymmetry'))
  const scoped = await agent.run({
    providerId: 'openai',
    messages: [{ role: 'user', content: '反对称和对称怎么区分？' }],
    context
  })
  assert.equal(scoped.text, '一句话解释')
  assert.equal(cdnLoads, 1)
  const scopedSystem = providerCalls[0].messages[0].content
  assert.equal(providerCalls[0].messages[0].role, 'system')
  assert.match(scopedSystem, /TOPIC_SKILL_RULE/)
  assert.match(scopedSystem, /当前任务：单个知识点 AI 详解/)
  assert.match(scopedSystem, /<knowledge_point_context>/)
  assert.match(scopedSystem, /当前知识点：反对称性/)
  assert.match(scopedSystem, /不得超出科目“离散数学”/)
  assert.ok(!scopedSystem.includes('sk-topic-secret'))

  await agent.run({
    providerId: 'openai',
    messages: [{ role: 'user', content: '离散数学怎么复习？' }]
  })
  assert.equal(cdnLoads, 2, '每次对话都应强制刷新 SKILL')
  const genericSystem = providerCalls[1].messages[0].content
  assert.match(genericSystem, /TOPIC_SKILL_RULE/)
  assert.doesNotMatch(genericSystem, /<knowledge_point_context>/)
  assert.doesNotMatch(genericSystem, /当前任务：单个知识点 AI 详解/)
})

test('知识卡详情保留原 AI 解析入口且不新增 AI 详解按钮，上下文标题与快捷问题按纯文本转义', () => {
  const detailHtml = details(db, db.byId.get('antisymmetry'))
  assert.match(detailHtml, /data-ai="antisymmetry"/)
  assert.match(detailHtml, /AI 解析/)
  assert.doesNotMatch(detailHtml, /data-topic-ai/)
  assert.doesNotMatch(detailHtml, /AI 详解/)

  const base = renderAgentBase()
  assert.match(base, /id="agent-context"/)
  assert.doesNotMatch(base, /id="agent-provider"/)
  assert.match(base, /id="agent-skill-panel"/)
  assert.match(base, /data-key-open>模型配置</)

  const contextHtml = renderAgentContext({
    kind: 'topic',
    title: '<img src=x onerror=alert(1)>',
    subject: '离散数学',
    chapterName: '"><script>'
  })
  assert.doesNotMatch(contextHtml, /<img src=x/)
  assert.doesNotMatch(contextHtml, /<script>/)
  assert.match(contextHtml, /&lt;img src=x onerror=alert\(1\)&gt;/)
  assert.match(contextHtml, /AI 详解/)
  assert.match(contextHtml, /离散数学/)

  const emptyHtml = renderAgentEmpty(true, {
    kind: 'topic',
    title: '"><script>alert(1)</script>',
    subject: '<b>离散数学</b>',
    quickPrompts: ['"><script>bad()</script>', '和对称性有什么区别？']
  })
  assert.doesNotMatch(emptyHtml, /<script>/)
  assert.doesNotMatch(emptyHtml, /<b>离散数学<\/b>/)
  assert.match(emptyHtml, /data-agent-prompt=/)
  assert.match(emptyHtml, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/)
  assert.match(emptyHtml, /和对称性有什么区别？/)
})
