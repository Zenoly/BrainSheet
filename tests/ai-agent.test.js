import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createKeyStore } from '#app/ai/keystore'
import { createAdapter } from '#app/ai/adapters'
import { getProvider } from '#app/ai/providers'
import { createSkillEngine } from '#app/ai/skills'
import { createAgent } from '#app/ai/agent'
import { renderKeyBody, renderSkillSummary, renderSkillStatus, renderAgentBase } from '#app/components/ai'
import { buildPage } from '../scripts/build.mjs'

const encoder = new TextEncoder()

function streamResponse(chunks, contentType = 'text/event-stream') {
  const body = new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk))
      controller.close()
    }
  })
  return new Response(body, { status: 200, headers: { 'Content-Type': contentType } })
}

function jsonResponse(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers }
  })
}

// 仅测试用的内存 IndexedDB，模拟 KeyStore 用到的 open / transaction / getAll / put / delete。
function createFakeIndexedDB() {
  const databases = new Map()
  function createDatabase(name, version) {
    const stores = new Map()
    const db = {
      name,
      version,
      objectStoreNames: { contains: storeName => stores.has(storeName) },
      createObjectStore(storeName, options) {
        const store = { keyPath: options.keyPath, rows: new Map() }
        stores.set(storeName, store)
        return {}
      },
      transaction(storeName) {
        const store = stores.get(storeName)
        const transaction = {
          error: null,
          oncomplete: null,
          onerror: null,
          onabort: null,
          objectStore() {
            return {
              get(key) {
                const request = {}
                queueMicrotask(() => {
                  request.result = store.rows.get(key)
                  request.onsuccess?.()
                  queueMicrotask(() => transaction.oncomplete?.())
                })
                return request
              },
              getAll() {
                const request = {}
                queueMicrotask(() => {
                  request.result = [...store.rows.values()]
                  request.onsuccess?.()
                  queueMicrotask(() => transaction.oncomplete?.())
                })
                return request
              },
              put(record) {
                const request = {}
                queueMicrotask(() => {
                  store.rows.set(record[store.keyPath], record)
                  request.result = record[store.keyPath]
                  request.onsuccess?.()
                  queueMicrotask(() => transaction.oncomplete?.())
                })
                return request
              },
              delete(key) {
                const request = {}
                queueMicrotask(() => {
                  store.rows.delete(key)
                  request.result = undefined
                  request.onsuccess?.()
                  queueMicrotask(() => transaction.oncomplete?.())
                })
                return request
              }
            }
          }
        }
        return transaction
      },
      close() {}
    }
    return db
  }
  return {
    databases,
    open(name, version = 1) {
      const request = {}
      queueMicrotask(() => {
        let db = databases.get(name)
        const needsUpgrade = !db
        if (!db) {
          db = createDatabase(name, version)
          databases.set(name, db)
        }
        request.result = db
        if (needsUpgrade) request.onupgradeneeded?.()
        request.onsuccess?.()
      })
      return request
    }
  }
}

const baselineSkills = {
  version: 'test-baseline',
  updatedAt: '2026-01-01T00:00:00.000Z',
  skills: [
    {
      id: 'base-skill',
      name: '内置技能',
      description: '离线可用',
      instructions: '内置基线技能说明'
    }
  ]
}

test('KeyStore 只在 IndexedDB 保存 Key，并用 models 请求验证有效性', async () => {
  const idb = createFakeIndexedDB()
  const calls = []
  const fetchImpl = async (url, init = {}) => {
    calls.push({ url: String(url), init })
    return jsonResponse({ data: [{ id: 'model-a' }, { id: 'model-b' }] })
  }
  const store = createKeyStore({ indexedDB: idb, fetchImpl, now: () => 123456 })
  const saved = await store.save({
    provider: 'openai',
    apiKey: 'sk-secret-openai-123',
    baseUrl: 'https://api.openai.com/v1/',
    model: 'model-a'
  })
  assert.equal(saved.apiKey, 'sk-secret-openai-123')
  assert.equal(saved.updatedAt, 123456)
  assert.deepEqual(saved.models, ['model-a', 'model-b'])
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, 'https://api.openai.com/v1/models')
  assert.equal(calls[0].init.method, 'GET')
  assert.equal(calls[0].init.headers.Authorization, 'Bearer sk-secret-openai-123')
  assert.equal(calls[0].init.body, undefined)
  assert.ok(!calls[0].url.includes('sk-secret'))

  const reopened = createKeyStore({ indexedDB: idb })
  assert.equal((await reopened.get('openai')).apiKey, 'sk-secret-openai-123')
  assert.equal((await reopened.list()).length, 1)
  await reopened.remove('openai')
  assert.equal(await reopened.get('openai'), null)
  assert.equal((await reopened.list()).length, 0)

  const badKey = 'sk-bad-key-xyz'
  const failFetch = async () => jsonResponse({ error: { message: 'invalid ' + badKey } }, 401)
  const failing = createKeyStore({ indexedDB: createFakeIndexedDB(), fetchImpl: failFetch })
  await assert.rejects(
    () => failing.save({ provider: 'anthropic', apiKey: badKey, baseUrl: 'https://api.anthropic.com', model: 'claude' }),
    error => {
      assert.match(error.message, /API Key 无效/)
      assert.ok(!error.message.includes(badKey))
      return true
    }
  )
  assert.equal(await failing.get('anthropic'), null)
  assert.doesNotMatch(readFileSync(new URL('../src/ai/keystore.js', import.meta.url), 'utf8'), /localStorage/)
})

test('IndexedDB 不可用时拒绝保存，且不发送验证请求', async () => {
  let requested = 0
  const store = createKeyStore({
    indexedDB: null,
    fetchImpl: async () => {
      requested++
      return jsonResponse({ data: [] })
    }
  })
  await assert.rejects(
    () => store.save({
      provider: 'openai',
      apiKey: 'sk-unavailable-idb',
      baseUrl: 'https://api.openai.com/v1',
      model: 'gpt-test'
    }),
    /IndexedDB/
  )
  assert.equal(requested, 0)
})

test('流式回复取消后立即停止，取消在响应体读取期间持续生效', async () => {
  let streamController
  const body = new ReadableStream({
    start(controller) {
      streamController = controller
    }
  })
  const fetchImpl = async (url, init = {}) => {
    if (String(url).endsWith('/models')) return jsonResponse({ data: [] })
    init.signal.addEventListener('abort', () => {
      try {
        streamController.error(new DOMException('Aborted', 'AbortError'))
      } catch {}
    })
    streamController.enqueue(encoder.encode(
      'data: {"choices":[{"delta":{"content":"部分"}}]}\n\n'
    ))
    return new Response(body, {
      status: 200,
      headers: { 'Content-Type': 'text/event-stream' }
    })
  }
  const adapter = createAdapter({
    provider: 'openai',
    apiKey: 'sk-abort-test',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-test'
  }, { fetchImpl })
  const controller = new AbortController()
  const pieces = []
  await assert.rejects(
    () => adapter.streamChat({
      messages: [{ role: 'user', content: '你好' }],
      signal: controller.signal,
      onText: text => {
        pieces.push(text)
        controller.abort()
      }
    }),
    error => error?.name === 'AbortError'
  )
  assert.deepEqual(pieces, ['部分'])
})

test('Alibaba Token Plan（中国站）预设使用专属 Base URL、OpenAI 兼容协议与同源代理', async () => {
  const provider = getProvider('alibaba-token-plan-cn')
  assert.ok(provider)
  assert.equal(provider.name, 'Alibaba Token Plan（中国站）')
  assert.equal(provider.protocol, 'openai')
  assert.equal(provider.baseUrl, 'https://token-plan.cn-beijing.maas.aliyuncs.com/compatible-mode/v1')
  assert.equal(provider.model, 'qwen3.7-plus')

  const calls = []
  const fetchImpl = async (url, init = {}) => {
    calls.push({ url: String(url), init })
    if (String(url).endsWith('/models')) {
      return jsonResponse({ data: [{ id: 'qwen3.7-plus' }, { id: 'auto' }] })
    }
    if (String(url).endsWith('/chat/completions')) {
      return streamResponse([
        'data: {"choices":[{"delta":{"content":"阿里"}}]}\n\n',
        'data: [DONE]\n\n'
      ])
    }
    throw new Error('unexpected request ' + url)
  }
  const adapter = createAdapter({
    provider: provider.id,
    apiKey: 'sk-sp-test-secret',
    baseUrl: provider.baseUrl,
    model: provider.model
  }, { fetchImpl, localProxy: true })
  const models = await adapter.listModels()
  assert.deepEqual(models, ['qwen3.7-plus', 'auto'])
  assert.equal(calls[0].url, '/api/ai/alibaba-token-plan-cn/models')
  assert.equal(calls[0].init.method, 'GET')
  assert.equal(calls[0].init.headers.Authorization, 'Bearer sk-sp-test-secret')
  const result = await adapter.streamChat({
    system: '系统提示',
    messages: [{ role: 'user', content: '你好' }],
    onText: () => {}
  })
  assert.equal(result.content, '阿里')
  assert.equal(calls[1].url, '/api/ai/alibaba-token-plan-cn/chat/completions')
  const body = JSON.parse(calls[1].init.body)
  assert.equal(body.model, 'qwen3.7-plus')
  assert.ok(!calls[1].init.body.includes('sk-sp-test-secret'))

  // 离线页面未启用本机代理时给出明确提示，不尝试直连不可跨域的网关。
  let offlineCalls = 0
  const offlineAdapter = createAdapter({
    provider: provider.id,
    apiKey: 'sk-sp-test-secret',
    baseUrl: provider.baseUrl,
    model: provider.model
  }, { fetchImpl: async () => { offlineCalls++; return jsonResponse({ data: [] }) } })
  await assert.rejects(() => offlineAdapter.listModels(), /本机代理/)

  // 用户填写自定义 CORS 网关地址时保持直连，不强制改写成本机代理。
  const customCalls = []
  const customAdapter = createAdapter({
    provider: provider.id,
    apiKey: 'sk-sp-test-secret',
    baseUrl: 'https://gateway.example.com/v1',
    model: provider.model
  }, {
    localProxy: true,
    fetchImpl: async url => {
      customCalls.push(String(url))
      return jsonResponse({ data: [{ id: 'qwen3.7-plus' }] })
    }
  })
  await customAdapter.listModels()
  assert.equal(customCalls[0], 'https://gateway.example.com/v1/models')
  assert.equal(offlineCalls, 0)

  const keyHtml = renderKeyBody({ saved: [], selected: 'alibaba-token-plan-cn' })
  assert.match(keyHtml, /Alibaba Token Plan（中国站）/)
  assert.match(keyHtml, /token-plan\.cn-beijing\.maas\.aliyuncs\.com\/compatible-mode\/v1/)
  assert.match(keyHtml, /qwen3\.7-plus/)
  assert.match(keyHtml, /id="key-proxy-note"/)
  assert.match(keyHtml, /本机同源代理/)
})

test('Anthropic 单独适配：使用 models 列表验证并流式返回', async () => {
  const calls = []
  const fetchImpl = async (url, init = {}) => {
    calls.push({ url: String(url), init })
    if (String(url).endsWith('/v1/models')) return jsonResponse({ data: [{ id: 'claude-test' }] })
    if (String(url).endsWith('/v1/messages')) {
      return streamResponse([
        'event: message_start\ndata: {"type":"message_start","message":{"id":"m1"}}\n\n',
        'event: content_block_start\ndata: {"type":"content_block_start","index":0,"content_block":{"type":"text","text":""}}\n\n',
        'event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"你"}}\n\n',
        'event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"好"}}\n\n',
        'event: message_stop\ndata: {"type":"message_stop"}\n\n'
      ])
    }
    throw new Error('unexpected url ' + url)
  }
  const adapter = createAdapter({
    provider: 'anthropic',
    apiKey: 'sk-ant-test',
    baseUrl: 'https://api.anthropic.com',
    model: 'claude-test'
  }, { fetchImpl })
  const models = await adapter.listModels()
  assert.deepEqual(models, ['claude-test'])
  assert.equal(calls[0].url, 'https://api.anthropic.com/v1/models')
  assert.equal(calls[0].init.headers['x-api-key'], 'sk-ant-test')
  assert.equal(calls[0].init.headers['anthropic-version'], '2023-06-01')
  assert.equal(calls[0].init.headers['anthropic-dangerous-direct-browser-access'], 'true')

  let streamed = ''
  const result = await adapter.streamChat({
    system: '系统提示',
    messages: [{ role: 'user', content: '你好' }],
    onText: text => { streamed += text }
  })
  assert.equal(result.content, '你好')
  assert.equal(streamed, '你好')
  assert.equal(calls[1].url, 'https://api.anthropic.com/v1/messages')
  assert.equal(calls[1].init.headers['x-api-key'], 'sk-ant-test')
  const body = JSON.parse(calls[1].init.body)
  assert.equal(body.model, 'claude-test')
  assert.equal(body.system, '系统提示')
  assert.equal(body.stream, true)
  assert.equal(body.messages[0].content, '你好')
  assert.ok(!calls[1].init.body.includes('sk-ant-test'))
})

test('Skill 引擎从 CDN 拉取技能数据，并支持热更新与离线基线回退', async () => {
  let clock = 1000
  let manifest = {
    version: '1',
    skills: [
      { id: 'tutor', name: '教练', description: '第一版', instructions: '第一版技能说明' }
    ]
  }
  const fetched = []
  const fetchImpl = async url => {
    fetched.push(String(url))
    if (String(url) === 'https://cdn.test/skills/skills.json') return jsonResponse(manifest)
    if (String(url) === 'https://cdn.test/skills/tutor.md') return new Response('来自 CDN 的 Markdown 技能', { status: 200 })
    return new Response('not found', { status: 404 })
  }
  const engine = createSkillEngine({
    cdnUrl: 'https://cdn.test/skills/skills.json',
    fallback: baselineSkills,
    fetchImpl,
    now: () => clock,
    ttlMs: 100
  })
  const first = await engine.load()
  assert.equal(first.source, 'cdn')
  assert.match(engine.getSystemPrompt(), /第一版技能说明/)
  assert.match(engine.getSystemPrompt(), /运行时注入的 SKILL 体系/)

  manifest = {
    version: '2',
    skills: [
      { id: 'tutor', name: '教练', description: '第二版', url: 'tutor.md' }
    ]
  }
  clock += 50
  await engine.load()
  assert.match(engine.getSystemPrompt(), /第一版技能说明/)
  assert.doesNotMatch(engine.getSystemPrompt(), /来自 CDN 的 Markdown/)

  clock += 100
  const updated = await engine.load()
  assert.equal(updated.version, '2')
  assert.match(engine.getSystemPrompt(), /来自 CDN 的 Markdown 技能/)
  assert.doesNotMatch(engine.getSystemPrompt(), /第一版技能说明/)
  assert.ok(fetched.includes('https://cdn.test/skills/tutor.md'))

  // 强制刷新也可以立即拿到新版本，不需要前端重新发版。
  manifest = {
    version: '3',
    skills: [{ id: 'tutor', name: '教练', instructions: '第三版技能说明' }]
  }
  await engine.refresh()
  assert.match(engine.getSystemPrompt(), /第三版技能说明/)

  const offline = createSkillEngine({
    cdnUrl: 'https://cdn.test/skills/skills.json',
    fallback: baselineSkills,
    fetchImpl: async () => { throw new Error('offline') }
  })
  const state = await offline.load()
  assert.equal(state.source, 'fallback')
  assert.match(offline.getSystemPrompt(), /内置基线技能说明/)
  assert.match(offline.status().error, /offline/)
})

test('Agent 在 OpenAI 兼容与 Anthropic 模型上都注入 SKILL，并支持 MCP 工具循环', async () => {
  const idb = createFakeIndexedDB()
  const providerCalls = []
  const mcpCalls = []
  const cdnCalls = []
  const state = {
    openaiTurn: 0,
    anthropicTurn: 0
  }
  const fetchImpl = async (url, init = {}) => {
    const target = String(url)
    if (target.endsWith('/models')) {
      if (init.headers?.['x-api-key']) return jsonResponse({ data: [{ id: 'claude-test' }] })
      return jsonResponse({ data: [{ id: 'gpt-test' }] })
    }
    if (target === 'https://cdn.test/skills.json') {
      cdnCalls.push({ url: target, init })
      return jsonResponse({
        version: 'cdn-1',
        skills: [
          {
            id: 'math-coach',
            name: '数学教练',
            instructions: 'MATH_SKILL_INSTRUCTION',
            mcp: { url: 'https://mcp.test/mcp' }
          }
        ]
      })
    }
    if (target === 'https://mcp.test/mcp') {
      const payload = JSON.parse(init.body)
      mcpCalls.push({ payload, init })
      if (payload.method === 'initialize') {
        return jsonResponse({ jsonrpc: '2.0', id: payload.id, result: { protocolVersion: '2025-03-26', capabilities: {} } }, 200, { 'Mcp-Session-Id': 'sess-1' })
      }
      if (payload.method === 'notifications/initialized') return new Response(null, { status: 202 })
      if (payload.method === 'tools/list') {
        return jsonResponse({
          jsonrpc: '2.0',
          id: payload.id,
          result: {
            tools: [{
              name: 'add',
              description: '计算加法',
              inputSchema: { type: 'object', properties: { a: { type: 'number' }, b: { type: 'number' } } }
            }]
          }
        })
      }
      if (payload.method === 'tools/call') {
        return jsonResponse({
          jsonrpc: '2.0',
          id: payload.id,
          result: { content: [{ type: 'text', text: '3' }] }
        })
      }
    }
    if (target === 'https://api.openai.com/v1/chat/completions' || target === 'https://proxy.test/v1/chat/completions') {
      providerCalls.push({ target, init, body: JSON.parse(init.body) })
      state.openaiTurn++
      if (state.openaiTurn === 1) {
        return streamResponse([
          'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"id":"call_1","type":"function","function":{"name":"math-coach__add","arguments":"{\\"a\\":1,"}}]}}]}\n\n',
          'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"arguments":"\\"b\\":2}"}}]}}]}\n\n',
          'data: [DONE]\n\n'
        ])
      }
      return streamResponse([
        'data: {"choices":[{"delta":{"content":"结果是 "}}]}\n\n',
        'data: {"choices":[{"delta":{"content":"3"}}]}\n\n',
        'data: [DONE]\n\n'
      ])
    }
    if (target === 'https://api.anthropic.com/v1/messages') {
      providerCalls.push({ target, init, body: JSON.parse(init.body) })
      state.anthropicTurn++
      return streamResponse([
        'event: content_block_start\ndata: {"type":"content_block_start","index":0,"content_block":{"type":"text","text":""}}\n\n',
        'event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"Claude "}}\n\n',
        'event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"回复"}}\n\n',
        'event: message_stop\ndata: {"type":"message_stop"}\n\n'
      ])
    }
    throw new Error('unexpected request ' + target)
  }

  const keyStore = createKeyStore({ indexedDB: idb, fetchImpl })
  await keyStore.save({
    provider: 'openai',
    apiKey: 'sk-openai-secret',
    baseUrl: 'https://proxy.test/v1',
    model: 'gpt-test'
  })
  await keyStore.save({
    provider: 'anthropic',
    apiKey: 'sk-ant-secret',
    baseUrl: 'https://api.anthropic.com',
    model: 'claude-test'
  })
  const skillEngine = createSkillEngine({
    cdnUrl: 'https://cdn.test/skills.json',
    fallback: baselineSkills,
    fetchImpl,
    ttlMs: 0
  })
  const agent = createAgent({ keyStore, skillEngine, fetchImpl })

  const events = []
  const first = await agent.run({
    providerId: 'openai',
    messages: [{ role: 'user', content: '1+2 等于多少？' }],
    onEvent: event => events.push(event)
  })
  assert.equal(first.text, '结果是 3')
  assert.equal(first.steps, 2)
  assert.ok(events.some(event => event.type === 'delta' && event.text === '结果是 '))
  assert.ok(events.some(event => event.type === 'tool' && event.status === 'start' && event.name === 'math-coach__add'))
  assert.ok(events.some(event => event.type === 'tool' && event.status === 'done' && event.name === 'math-coach__add'))
  assert.equal(providerCalls.length, 2)
  assert.equal(providerCalls[0].target, 'https://proxy.test/v1/chat/completions')
  assert.equal(providerCalls[0].init.headers.Authorization, 'Bearer sk-openai-secret')
  assert.equal(providerCalls[0].body.messages[0].role, 'system')
  assert.match(providerCalls[0].body.messages[0].content, /MATH_SKILL_INSTRUCTION/)
  assert.equal(providerCalls[0].body.tools[0].function.name, 'math-coach__add')
  assert.equal(providerCalls[1].body.messages.at(-1).role, 'tool')
  assert.equal(providerCalls[1].body.messages.at(-1).content, '3')
  assert.ok(!JSON.stringify(providerCalls.map(call => call.body)).includes('sk-openai-secret'))
  assert.ok(!JSON.stringify(cdnCalls).includes('sk-openai-secret'))
  assert.ok(!JSON.stringify(mcpCalls.map(call => call.payload)).includes('sk-openai-secret'))
  assert.ok(mcpCalls.every(call => call.init.headers['Mcp-Session-Id'] === undefined || call.init.headers['Mcp-Session-Id'] === 'sess-1'))
  assert.equal(mcpCalls.find(call => call.payload.method === 'tools/call').payload.params.name, 'add')
  assert.deepEqual(mcpCalls.find(call => call.payload.method === 'tools/call').payload.params.arguments, { a: 1, b: 2 })

  const secondEvents = []
  const second = await agent.run({
    providerId: 'anthropic',
    messages: [{ role: 'user', content: '你好' }],
    onEvent: event => secondEvents.push(event)
  })
  assert.equal(second.text, 'Claude 回复')
  assert.ok(secondEvents.some(event => event.type === 'delta' && event.text === 'Claude '))
  const anthropicCall = providerCalls.at(-1)
  assert.equal(anthropicCall.target, 'https://api.anthropic.com/v1/messages')
  assert.equal(anthropicCall.init.headers['x-api-key'], 'sk-ant-secret')
  assert.match(anthropicCall.body.system, /MATH_SKILL_INSTRUCTION/)
  assert.equal(anthropicCall.body.messages[0].content, '你好')
  assert.equal(anthropicCall.body.tools[0].name, 'math-coach__add')

  // 刷新页面后重新创建 KeyStore 仍能读到 Key，无需重填。
  const reopenedStore = createKeyStore({ indexedDB: idb, fetchImpl })
  assert.equal((await reopenedStore.get('openai')).apiKey, 'sk-openai-secret')
  assert.equal((await reopenedStore.get('anthropic')).apiKey, 'sk-ant-secret')
})

test('Anthropic 工具调用使用 tool_use / tool_result 消息格式', async () => {
  const providerCalls = []
  const fetchImpl = async (url, init = {}) => {
    const target = String(url)
    if (target === 'https://cdn.test/skills.json') {
      return jsonResponse({
        version: '1',
        skills: [{
          id: 'calc',
          name: '计算',
          instructions: '使用计算工具',
          mcp: { url: 'https://mcp.test/mcp' }
        }]
      })
    }
    if (target === 'https://mcp.test/mcp') {
      const payload = JSON.parse(init.body)
      if (payload.method === 'initialize') return jsonResponse({ jsonrpc: '2.0', id: payload.id, result: { protocolVersion: '2025-03-26' } })
      if (payload.method === 'notifications/initialized') return new Response(null, { status: 202 })
      if (payload.method === 'tools/list') {
        return jsonResponse({
          jsonrpc: '2.0',
          id: payload.id,
          result: { tools: [{ name: 'double', description: '翻倍', inputSchema: { type: 'object', properties: { n: { type: 'number' } } } }] }
        })
      }
      if (payload.method === 'tools/call') {
        return jsonResponse({ jsonrpc: '2.0', id: payload.id, result: { content: [{ type: 'text', text: '42' }] } })
      }
    }
    if (target === 'https://api.anthropic.com/v1/messages') {
      providerCalls.push(JSON.parse(init.body))
      if (providerCalls.length === 1) {
        return streamResponse([
          'event: content_block_start\ndata: {"type":"content_block_start","index":0,"content_block":{"type":"tool_use","id":"toolu_1","name":"calc__double","input":{}}}\n\n',
          'event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"input_json_delta","partial_json":"{\\"n\\":21}"}}\n\n',
          'event: content_block_stop\ndata: {"type":"content_block_stop","index":0}\n\n',
          'event: message_stop\ndata: {"type":"message_stop"}\n\n'
        ])
      }
      return streamResponse([
        'event: content_block_start\ndata: {"type":"content_block_start","index":0,"content_block":{"type":"text","text":""}}\n\n',
        'event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"42"}}\n\n',
        'event: message_stop\ndata: {"type":"message_stop"}\n\n'
      ])
    }
    throw new Error('unexpected ' + target)
  }
  const record = {
    provider: 'anthropic',
    apiKey: 'sk-ant-secret',
    baseUrl: 'https://api.anthropic.com',
    model: 'claude-test'
  }
  const keyStore = { get: async id => id === 'anthropic' ? record : null }
  const skillEngine = createSkillEngine({ cdnUrl: 'https://cdn.test/skills.json', fetchImpl, ttlMs: 0 })
  const agent = createAgent({ keyStore, skillEngine, fetchImpl })
  const result = await agent.run({
    providerId: 'anthropic',
    messages: [{ role: 'user', content: '21 的两倍' }]
  })
  assert.equal(result.text, '42')
  assert.equal(providerCalls.length, 2)
  assert.equal(providerCalls[0].tools[0].input_schema.type, 'object')
  const toolUse = providerCalls[1].messages.find(message => message.role === 'assistant').content
    .find(block => block.type === 'tool_use')
  assert.equal(toolUse.id, 'toolu_1')
  assert.deepEqual(toolUse.input, { n: 21 })
  const toolResult = providerCalls[1].messages.find(message => message.role === 'user' && Array.isArray(message.content))
    .content.find(block => block.type === 'tool_result')
  assert.equal(toolResult.tool_use_id, 'toolu_1')
  assert.equal(toolResult.content, '42')
  assert.ok(!JSON.stringify(providerCalls).includes('sk-ant-secret'))
})

test('用户菜单、模型配置与 AI 详解页面结构及安全渲染', () => {
  const html = buildPage()
  assert.match(html, /id="user-btn"[^>]*aria-haspopup="menu"/)
  assert.match(html, /role="menuitem"[^>]*data-key-open>模型配置</)
  assert.doesNotMatch(html, /data-agent-open/)
  assert.doesNotMatch(html, /role="menuitem"[^>]*>API Key</)
  assert.doesNotMatch(html, /BYOK/)
  assert.match(html, /<dialog id="api-key-dialog"/)
  assert.match(html, /<dialog id="agent-dialog"/)
  assert.match(html, /<h2 id="api-key-title">模型配置<\/h2>/)
  assert.match(html, /<h2 id="agent-title">AI 详解<\/h2>/)
  assert.match(html, /<script type="application\/json" id="skills-baseline">/)
  assert.match(html, /<script type="application\/json" id="ai-config">/)
  assert.match(html, /\.agent-messages/)
  const { imports } = JSON.parse(html.match(/type="importmap">([^<]+)/)[1])
  for (const module of ['#app/ai/agent', '#app/ai/keystore', '#app/ai/skills', '#app/ai/adapters', '#app/ai/mcp', '#app/components/ai', '#app/core/ai-controller']) {
    assert.ok(imports[module], '缺少模块 ' + module)
  }

  const keyHtml = renderKeyBody({
    saved: [{
      provider: 'openai',
      apiKey: 'sk-should-not-render',
      baseUrl: 'https://api.openai.com/v1',
      model: 'gpt-test',
      models: ['gpt-test'],
      updatedAt: 1760000000000
    }],
    selected: 'openai'
  })
  assert.doesNotMatch(keyHtml, /sk-should-not-render/)
  assert.doesNotMatch(keyHtml, /BYOK/)
  assert.match(keyHtml, /已保存，输入新 Key 可替换/)
  assert.match(keyHtml, /gpt-test/)
  assert.match(keyHtml, /IndexedDB/)
  assert.match(keyHtml, /验证并保存/)
  assert.match(keyHtml, /已配置的模型/)
  assert.match(keyHtml, /AI 解析使用/)

  const skillHtml = renderSkillStatus({
    source: 'cdn',
    version: '2',
    skills: [{ id: 'x', name: '<img src=x onerror=alert(1)>', description: '"><script>', mcpTools: [] }],
    error: ''
  })
  assert.doesNotMatch(skillHtml, /<img src=x/)
  assert.doesNotMatch(skillHtml, /<script>/)
  assert.match(skillHtml, /&lt;img src=x onerror=alert\(1\)&gt;/)
  assert.equal(renderSkillSummary(null, true), '正在加载技能…')
  assert.equal(renderSkillSummary({ source: 'cdn', skills: [{}, {}, {}], error: '' }), '已加载 3 个技能 · CDN 实时')
  assert.equal(renderSkillSummary({ source: 'fallback', skills: [{}], error: 'offline' }), '已加载 1 个技能 · 内置基线 · 更新失败')

  const agentHtml = renderAgentBase()
  assert.doesNotMatch(agentHtml, /BYOK/)
  assert.doesNotMatch(agentHtml, /id="agent-provider"/)
  assert.doesNotMatch(agentHtml, /项">模型</)
  assert.match(agentHtml, /id="agent-model-info"/)
  assert.match(agentHtml, /data-key-open>模型配置</)
  assert.match(agentHtml, /id="agent-skill-panel"/)
  assert.match(agentHtml, /id="agent-refresh-skills"/)
  assert.match(agentHtml, /id="agent-context"/)
})
