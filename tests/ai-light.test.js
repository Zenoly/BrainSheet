import test from 'node:test'
import assert from 'node:assert/strict'
import { loadData } from '../scripts/data.mjs'
import { createCatalog } from '#app/content/catalog'
import { answer } from '#app/ai/answer'
import { createLightExplainer } from '#app/ai/light'
import { buildTopicContext, formatTopicContext } from '#app/ai/topic-context'
import { details, questionForm, bindQuestions } from '#app/components/dialog'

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

function createPanel() {
  const field = { value: '', focused: false, focus() { this.focused = true } }
  const result = { textContent: '' }
  const aiBox = { hidden: true }
  const aiResult = { textContent: '' }
  const form = { onsubmit: null }
  const buttons = ['怎么理解', '举个例子', '哪里容易错', '概念对比'].map(q => ({
    dataset: { q },
    onclick: null
  }))
  const panel = {
    querySelector(selector) {
      return {
        '#question': field,
        '#result': result,
        '#ai-light': aiBox,
        '#ai-result': aiResult,
        '#ask': form
      }[selector] || null
    },
    querySelectorAll(selector) {
      return selector === '[data-q]' ? buttons : []
    }
  }
  return { panel, field, result, aiBox, aiResult, form, buttons }
}

test('AI 轻解析使用最近保存的模型与当前知识点上下文，流式返回且不泄露 Key', async () => {
  const calls = []
  const fetchImpl = async (url, init = {}) => {
    calls.push({ url: String(url), init })
    return streamResponse([
      'data: {"choices":[{"delta":{"content":"反对称"}}]}\n\n',
      'data: {"choices":[{"delta":{"content":"不等于不对称"}}]}\n\n',
      'data: [DONE]\n\n'
    ])
  }
  const keyStore = {
    list: async () => [
      { provider: 'openai', apiKey: 'sk-old', baseUrl: 'https://api.openai.com/v1', model: 'old', updatedAt: 1 },
      { provider: 'openai', apiKey: 'sk-light-secret', baseUrl: 'https://api.openai.com/v1', model: 'gpt-light', updatedAt: 2 }
    ]
  }
  const explainer = createLightExplainer({ keyStore, fetchImpl })
  const context = buildTopicContext(db, 'antisymmetry')
  let started = null
  let streamed = ''
  const result = await explainer.explain({
    question: '和对称性有什么区别？',
    context,
    onStart: info => { started = info },
    onText: text => { streamed += text }
  })
  assert.deepEqual(started, { provider: 'openai', model: 'gpt-light' })
  assert.equal(result.text, '反对称不等于不对称')
  assert.equal(streamed, '反对称不等于不对称')
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, 'https://api.openai.com/v1/chat/completions')
  assert.equal(calls[0].init.method, 'POST')
  assert.equal(calls[0].init.headers.Authorization, 'Bearer sk-light-secret')
  const body = JSON.parse(calls[0].init.body)
  assert.equal(body.model, 'gpt-light')
  assert.equal(body.stream, true)
  assert.equal(body.tools, undefined)
  assert.equal(body.messages.length, 2)
  assert.equal(body.messages[0].role, 'system')
  assert.match(body.messages[0].content, /模式：单个知识点 AI 解析/)
  assert.match(body.messages[0].content, /当前知识点：反对称性/)
  assert.match(body.messages[0].content, /不得超出科目“离散数学”/)
  assert.equal(body.messages[1].role, 'user')
  assert.equal(body.messages[1].content, '和对称性有什么区别？')
  assert.ok(!calls[0].init.body.includes('sk-light-secret'))
  assert.ok(!calls[0].url.includes('sk-light-secret'))
})

test('未配置模型时 AI 轻解析直接跳过，不发起网络请求', async () => {
  let requested = 0
  const explainer = createLightExplainer({
    keyStore: { list: async () => [] },
    fetchImpl: async () => {
      requested++
      return streamResponse([])
    }
  })
  const result = await explainer.explain({
    question: '怎么理解',
    context: buildTopicContext(db, 'antisymmetry')
  })
  assert.equal(result, null)
  assert.equal(requested, 0)
})

test('AI 轻解析对 Alibaba Token Plan 中国站沿用同源代理并脱敏错误', async () => {
  const calls = []
  const fetchImpl = async (url, init = {}) => {
    calls.push({ url: String(url), init })
    return new Response(JSON.stringify({ error: { message: 'invalid sk-sp-light-secret' } }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' }
    })
  }
  const explainer = createLightExplainer({
    keyStore: {
      list: async () => [{
        provider: 'alibaba-token-plan-cn',
        apiKey: 'sk-sp-light-secret',
        baseUrl: 'https://token-plan.cn-beijing.maas.aliyuncs.com/compatible-mode/v1',
        model: 'qwen3.7-plus',
        updatedAt: 1
      }]
    },
    fetchImpl,
    localProxy: true
  })
  await assert.rejects(
    () => explainer.explain({
      question: '怎么理解',
      context: buildTopicContext(db, 'antisymmetry')
    }),
    error => {
      assert.match(error.message, /API Key 无效/)
      assert.ok(!error.message.includes('sk-sp-light-secret'))
      return true
    }
  )
  assert.equal(calls[0].url, '/api/ai/alibaba-token-plan-cn/chat/completions')
})

test('AI 实时解析页快捷问题只显示离线结果，点击解析后才流式调用轻解析', async () => {
  const { panel, field, result, aiBox, aiResult, form, buttons } = createPanel()
  const calls = []
  const lightAsk = async ({ topicId, question, onStart, onText }) => {
    calls.push({ topicId, question })
    onStart?.()
    onText?.('AI ')
    onText?.('轻解析')
    return { text: 'AI 轻解析' }
  }
  const cleanup = bindQuestions(panel, 'antisymmetry', (id, q) => answer(db, id, q), lightAsk)
  assert.match(result.textContent, /反对称性/)
  assert.equal(calls.length, 0, '打开页面不应自动请求模型')
  assert.equal(aiBox.hidden, true)

  // 点击常见问题：填入输入框、显示离线静态回答，不调用模型。
  const example = buttons.find(button => button.dataset.q === '举个例子')
  example.onclick()
  assert.equal(field.value, '举个例子')
  assert.match(result.textContent, /反对称性/)
  await new Promise(resolve => setTimeout(resolve, 0))
  assert.equal(calls.length, 0, '快捷问题不应自动请求模型')
  assert.equal(aiBox.hidden, true)

  // 用户点击“解析”后，才使用输入框中的问题调用模型。
  form.onsubmit({ preventDefault() {} })
  assert.match(result.textContent, /反对称性/)
  await new Promise(resolve => setTimeout(resolve, 0))
  assert.equal(calls.length, 1)
  assert.equal(calls[0].topicId, 'antisymmetry')
  assert.equal(calls[0].question, '举个例子')
  assert.equal(aiBox.hidden, false)
  assert.equal(aiResult.textContent, 'AI 轻解析')

  field.value = '和对称性有什么区别？'
  form.onsubmit({ preventDefault() {} })
  assert.match(result.textContent, /恒等关系/)
  await new Promise(resolve => setTimeout(resolve, 0))
  assert.equal(calls.length, 2)
  assert.equal(calls[1].question, '和对称性有什么区别？')

  // 关系校验仍走确定性本地逻辑，不调用模型。
  field.value = 'R={(1,2),(2,1)}'
  form.onsubmit({ preventDefault() {} })
  assert.match(result.textContent, /不满足反对称性/)
  await new Promise(resolve => setTimeout(resolve, 0))
  assert.equal(calls.length, 2)
  assert.equal(aiBox.hidden, true)
  cleanup()
})

test('AI 实时解析页保留原页面并预留轻解析结果区，不生成额外 AI 详解入口', () => {
  const detailHtml = details(db, db.byId.get('antisymmetry'))
  assert.match(detailHtml, /data-ai="antisymmetry"/)
  assert.doesNotMatch(detailHtml, /data-topic-ai/)
  assert.doesNotMatch(detailHtml, /AI 详解/)

  const formHtml = questionForm(db, db.byId.get('antisymmetry'))
  assert.match(formHtml, /AI 实时解析/)
  assert.match(formHtml, /id="ai-light"/)
  assert.match(formHtml, /id="ai-result"/)
  assert.match(formHtml, /AI 解析/)
  assert.doesNotMatch(formHtml, /data-topic-ai/)
  assert.doesNotMatch(formHtml, /AI 详解/)

  const context = buildTopicContext(db, 'antisymmetry')
  assert.match(formatTopicContext(context, { mode: '单个知识点 AI 轻解析' }), /模式：单个知识点 AI 轻解析/)
})
