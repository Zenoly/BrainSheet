import { consumeSSE } from '#app/ai/sse'
import { getProvider, trimBaseUrl } from '#app/ai/providers'
import { AI_PROXY_TARGETS, normalizeBaseUrl, proxyPathFor } from '#app/ai/proxy'

const ANTHROPIC_VERSION = '2023-06-01'
const DEFAULT_MAX_TOKENS = 2048

function defaultFetch(...args) {
  return globalThis.fetch(...args)
}

function redact(value, secret) {
  const text = String(value ?? '')
  return secret ? text.split(secret).join('***') : text
}

function isAbort(error) {
  return error?.name === 'AbortError' || error?.name === 'TimeoutError'
}

function networkError(error, apiKey, label, proxied) {
  if (isAbort(error)) return new Error('请求超时或已取消')
  const message = proxied
    ? '无法通过本机代理连接到 ' + label + '，请确认本机服务（npm start）仍在运行'
    : '无法连接到 ' + label + '，请检查网络或该厂商是否允许浏览器跨域请求'
  return new Error(redact(message, apiKey))
}

async function responseError(response, apiKey) {
  let detail = ''
  try {
    const text = await response.text()
    try {
      const body = JSON.parse(text)
      detail = body?.error?.message || body?.message || body?.error || ''
    } catch {
      detail = text
    }
  } catch {
    detail = ''
  }
  detail = redact(String(detail || '').replace(/\s+/g, ' ').trim().slice(0, 240), apiKey)
  const status = response.status
  if (status === 401 || status === 403) {
    return new Error('API Key 无效或没有访问权限（HTTP ' + status + '）')
  }
  if (status === 429) {
    return new Error('请求过于频繁或额度不足（HTTP 429）' + (detail ? '：' + detail : ''))
  }
  return new Error('模型服务返回错误（HTTP ' + status + '）' + (detail ? '：' + detail : ''))
}

function openaiHeaders(apiKey, json = false) {
  const headers = { Authorization: 'Bearer ' + apiKey }
  if (json) headers['Content-Type'] = 'application/json'
  return headers
}

function anthropicHeaders(apiKey, json = false) {
  const headers = {
    'x-api-key': apiKey,
    'anthropic-version': ANTHROPIC_VERSION,
    'anthropic-dangerous-direct-browser-access': 'true'
  }
  if (json) headers['Content-Type'] = 'application/json'
  return headers
}

function openaiBase(baseUrl) {
  return trimBaseUrl(baseUrl)
}

function anthropicBase(baseUrl) {
  const base = trimBaseUrl(baseUrl)
  return /\/v1$/.test(base) ? base : base + '/v1'
}

function parseArguments(value) {
  if (value && typeof value === 'object') return value
  if (!value) return {}
  try {
    const parsed = JSON.parse(String(value))
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
  } catch {
    return {}
  }
}

function toOpenAIMessages(messages) {
  return messages.map(message => {
    if (message.role === 'assistant') {
      const out = {
        role: 'assistant',
        content: message.content || (message.toolCalls?.length ? null : '')
      }
      if (message.toolCalls?.length) {
        out.tool_calls = message.toolCalls.map(call => ({
          id: call.id,
          type: 'function',
          function: {
            name: call.name,
            arguments: typeof call.arguments === 'string'
              ? call.arguments
              : JSON.stringify(call.arguments || {})
          }
        }))
      }
      return out
    }
    if (message.role === 'tool') {
      return {
        role: 'tool',
        tool_call_id: message.toolCallId,
        content: String(message.content ?? '')
      }
    }
    return { role: message.role, content: String(message.content ?? '') }
  })
}

function toOpenAITools(tools) {
  return tools.map(tool => ({
    type: 'function',
    function: {
      name: tool.name,
      description: tool.description || '',
      parameters: tool.inputSchema || { type: 'object', properties: {} }
    }
  }))
}

function toAnthropicMessages(messages) {
  const out = []
  for (const message of messages) {
    if (message.role === 'assistant') {
      const blocks = []
      if (message.content) blocks.push({ type: 'text', text: String(message.content) })
      for (const call of message.toolCalls || []) {
        blocks.push({
          type: 'tool_use',
          id: call.id,
          name: call.name,
          input: parseArguments(call.arguments)
        })
      }
      out.push({ role: 'assistant', content: blocks.length ? blocks : String(message.content || '') })
    } else if (message.role === 'tool') {
      const block = {
        type: 'tool_result',
        tool_use_id: message.toolCallId,
        content: String(message.content ?? '')
      }
      const last = out[out.length - 1]
      if (last && last.role === 'user' && Array.isArray(last.content)) {
        last.content.push(block)
      } else {
        out.push({ role: 'user', content: [block] })
      }
    } else {
      const content = String(message.content ?? '')
      const last = out[out.length - 1]
      if (last && last.role === 'user') {
        const previous = typeof last.content === 'string'
          ? [{ type: 'text', text: last.content }]
          : last.content
        previous.push({ type: 'text', text: content })
        last.content = previous
      } else {
        out.push({ role: 'user', content })
      }
    }
  }
  return out
}

function toAnthropicTools(tools) {
  return tools.map(tool => ({
    name: tool.name,
    description: tool.description || '',
    input_schema: tool.inputSchema || { type: 'object', properties: {} }
  }))
}

function normalizeModelList(body) {
  const list = Array.isArray(body?.data) ? body.data
    : Array.isArray(body?.models) ? body.models
      : Array.isArray(body) ? body : []
  const ids = []
  for (const item of list) {
    const id = typeof item === 'string' ? item : item?.id || item?.name
    if (typeof id === 'string' && id.trim() && !ids.includes(id.trim())) ids.push(id.trim())
  }
  return ids
}

function openaiChoiceResult(choice) {
  const message = choice?.message || choice?.delta || {}
  const content = typeof message.content === 'string' ? message.content : ''
  const toolCalls = (message.tool_calls || []).map((call, index) => ({
    id: call.id || 'call_' + index,
    name: call.function?.name || '',
    arguments: call.function?.arguments || '{}'
  })).filter(call => call.name)
  return { content, toolCalls }
}

function anthropicJsonResult(body) {
  let content = ''
  const toolCalls = []
  for (const block of body?.content || []) {
    if (block.type === 'text' && block.text) content += block.text
    if (block.type === 'tool_use') {
      toolCalls.push({
        id: block.id || 'call_' + toolCalls.length,
        name: block.name || '',
        arguments: JSON.stringify(block.input || {})
      })
    }
  }
  return { content, toolCalls: toolCalls.filter(call => call.name) }
}

export function createAdapter(config, { fetchImpl = defaultFetch, localProxy = false } = {}) {
  const preset = getProvider(config?.provider) || {}
  const protocol = preset.protocol || config?.protocol || 'openai'
  const apiKey = String(config?.apiKey || '').trim()
  const upstreamBaseUrl = trimBaseUrl(config?.baseUrl || preset.baseUrl || '')
  const proxyPath = localProxy ? proxyPathFor(config?.provider, upstreamBaseUrl) : ''
  const baseUrl = proxyPath || upstreamBaseUrl
  const fallbackModel = String(config?.model || preset.model || '').trim()
  const label = preset.name || config?.provider || '模型服务'
  const proxyTarget = AI_PROXY_TARGETS[config?.provider] || null
  const requiresLocalProxy = !!proxyTarget &&
    normalizeBaseUrl(upstreamBaseUrl) === proxyTarget.baseUrl &&
    !proxyPath

  function assertConfig() {
    if (!apiKey) throw new Error('请先填写 API Key')
    if (!baseUrl) throw new Error('请填写 API 地址')
    if (requiresLocalProxy) {
      throw new Error(label + ' 不支持浏览器直连，请通过 npm start 打开页面以使用本机代理')
    }
  }

  async function request(url, options, timeoutMs = 12000) {
    const { signal: externalSignal, ...rest } = options || {}
    const controller = new AbortController()
    let timedOut = false
    const forwardAbort = () => controller.abort()
    if (externalSignal) {
      if (externalSignal.aborted) controller.abort()
      else externalSignal.addEventListener('abort', forwardAbort, { once: true })
    }
    // 超时只约束等待响应头的时间；收到响应后停止计时，避免长回答流被总时长截断。
    const timer = timeoutMs
      ? setTimeout(() => {
        timedOut = true
        controller.abort()
      }, timeoutMs)
      : null
    try {
      const response = await fetchImpl(url, { ...rest, signal: controller.signal })
      if (timer) clearTimeout(timer)
      return response
    } catch (error) {
      if (externalSignal?.aborted) throw error
      if (timedOut || isAbort(error)) {
        throw new Error('模型服务请求超时，请稍后重试')
      }
      throw networkError(error, apiKey, label, Boolean(proxyPath))
    } finally {
      if (timer) clearTimeout(timer)
    }
  }

  async function listModels() {
    assertConfig()
    const url = protocol === 'anthropic'
      ? anthropicBase(baseUrl) + '/models'
      : openaiBase(baseUrl) + '/models'
    const response = await request(url, {
      method: 'GET',
      headers: protocol === 'anthropic' ? anthropicHeaders(apiKey) : openaiHeaders(apiKey)
    })
    if (!response.ok) throw await responseError(response, apiKey)
    let body
    try {
      body = await response.json()
    } catch {
      throw new Error('模型列表响应格式错误')
    }
    return normalizeModelList(body)
  }

  async function streamOpenAI({ model, system, messages, tools, signal, onText, maxTokens }) {
    const body = {
      model,
      stream: true,
      messages: [
        ...(system ? [{ role: 'system', content: system }] : []),
        ...toOpenAIMessages(messages)
      ]
    }
    if (Number.isFinite(maxTokens) && maxTokens > 0) body.max_tokens = maxTokens
    if (tools.length) body.tools = toOpenAITools(tools)
    const response = await request(openaiBase(baseUrl) + '/chat/completions', {
      method: 'POST',
      headers: openaiHeaders(apiKey, true),
      body: JSON.stringify(body),
      signal
    }, 60000)
    if (!response.ok) throw await responseError(response, apiKey)
    const contentType = response.headers.get('content-type') || ''
    if (!contentType.includes('text/event-stream')) {
      let parsed
      try {
        parsed = await response.json()
      } catch {
        throw new Error('模型响应格式错误')
      }
      if (parsed?.error) {
        throw new Error(redact(parsed.error.message || '模型服务返回错误', apiKey))
      }
      const result = openaiChoiceResult(parsed?.choices?.[0])
      if (result.content) onText?.(result.content)
      return { role: 'assistant', ...result }
    }
    let content = ''
    const partial = new Map()
    await consumeSSE(response, async ({ data }) => {
      const value = data.trim()
      if (!value || value === '[DONE]') return
      let chunk
      try {
        chunk = JSON.parse(value)
      } catch {
        return
      }
      if (chunk?.error) {
        throw new Error(redact(chunk.error.message || '模型服务返回错误', apiKey))
      }
      const choice = chunk?.choices?.[0]
      if (!choice) return
      const delta = choice.delta || choice.message || {}
      if (typeof delta.content === 'string' && delta.content) {
        content += delta.content
        onText?.(delta.content)
      }
      if (Array.isArray(delta.tool_calls)) {
        for (const call of delta.tool_calls) {
          const index = Number.isInteger(call.index) ? call.index : 0
          const current = partial.get(index) || { id: '', name: '', arguments: '' }
          if (call.id && !current.id) current.id = call.id
          const fn = call.function || {}
          if (fn.name) {
            current.name = current.name && current.name !== fn.name ? current.name + fn.name : fn.name
          }
          if (typeof fn.arguments === 'string') current.arguments += fn.arguments
          partial.set(index, current)
        }
      }
    })
    const toolCalls = [...partial.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([index, call]) => ({
        id: call.id || 'call_' + index + '_' + Math.random().toString(36).slice(2, 8),
        name: call.name,
        arguments: call.arguments || '{}'
      }))
      .filter(call => call.name)
    return { role: 'assistant', content, toolCalls }
  }

  async function streamAnthropic({ model, system, messages, tools, signal, onText, maxTokens }) {
    const body = {
      model,
      max_tokens: Number.isFinite(maxTokens) && maxTokens > 0 ? maxTokens : DEFAULT_MAX_TOKENS,
      stream: true,
      messages: toAnthropicMessages(messages)
    }
    if (system) body.system = system
    if (tools.length) body.tools = toAnthropicTools(tools)
    const response = await request(anthropicBase(baseUrl) + '/messages', {
      method: 'POST',
      headers: anthropicHeaders(apiKey, true),
      body: JSON.stringify(body),
      signal
    }, 60000)
    if (!response.ok) throw await responseError(response, apiKey)
    const contentType = response.headers.get('content-type') || ''
    if (!contentType.includes('text/event-stream')) {
      let parsed
      try {
        parsed = await response.json()
      } catch {
        throw new Error('模型响应格式错误')
      }
      if (parsed?.type === 'error' || parsed?.error) {
        throw new Error(redact(parsed.error?.message || '模型服务返回错误', apiKey))
      }
      const result = anthropicJsonResult(parsed)
      if (result.content) onText?.(result.content)
      return { role: 'assistant', ...result }
    }
    let content = ''
    const partial = new Map()
    await consumeSSE(response, async ({ data, event }) => {
      const value = data.trim()
      if (!value) return
      let chunk
      try {
        chunk = JSON.parse(value)
      } catch {
        return
      }
      const type = chunk.type || event
      if (type === 'error' || chunk.error) {
        const message = chunk.error?.message || chunk.message || '模型服务返回错误'
        throw new Error(redact(message, apiKey))
      }
      if (type === 'content_block_start') {
        const block = chunk.content_block || {}
        if (block.type === 'text' && block.text) {
          content += block.text
          onText?.(block.text)
        }
        if (block.type === 'tool_use') {
          partial.set(chunk.index ?? 0, {
            id: block.id || '',
            name: block.name || '',
            initial: block.input && typeof block.input === 'object' ? block.input : {},
            partial: ''
          })
        }
      } else if (type === 'content_block_delta') {
        const delta = chunk.delta || {}
        if (delta.type === 'text_delta' && delta.text) {
          content += delta.text
          onText?.(delta.text)
        } else if (delta.type === 'input_json_delta' && typeof delta.partial_json === 'string') {
          const current = partial.get(chunk.index ?? 0)
          if (current) current.partial += delta.partial_json
        }
      } else if (type === 'content_block_stop') {
        const current = partial.get(chunk.index ?? 0)
        if (current && current.partial) current.initial = parseArguments(current.partial)
      }
    })
    const toolCalls = [...partial.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([index, call]) => ({
        id: call.id || 'call_' + index + '_' + Math.random().toString(36).slice(2, 8),
        name: call.name,
        arguments: JSON.stringify(call.initial || {})
      }))
      .filter(call => call.name)
    return { role: 'assistant', content, toolCalls }
  }

  return {
    provider: config?.provider,
    protocol,
    baseUrl,
    model: fallbackModel,
    label,
    listModels,
    async streamChat({ model, system = '', messages = [], tools = [], signal, onText, maxTokens } = {}) {
      assertConfig()
      const chosen = String(model || fallbackModel || '').trim()
      if (!chosen) throw new Error('请填写模型名称')
      const input = { model: chosen, system, messages, tools, signal, onText, maxTokens }
      return protocol === 'anthropic' ? streamAnthropic(input) : streamOpenAI(input)
    }
  }
}
