import { parseSseText } from '#app/ai/sse'
import { trimBaseUrl } from '#app/ai/providers'

const MCP_PROTOCOL_VERSION = '2025-03-26'

function defaultFetch(...args) {
  return globalThis.fetch(...args)
}

async function fetchWithTimeout(fetchImpl, url, options, timeoutMs) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetchImpl(url, { ...options, signal: controller.signal })
  } catch (error) {
    if (error?.name === 'AbortError') throw new Error('MCP 服务请求超时')
    throw error
  } finally {
    clearTimeout(timer)
  }
}

// 兼容 MCP Streamable HTTP 的轻量客户端：JSON-RPC 2.0 + SSE / JSON 响应。
export function createMcpClient({
  url,
  fetchImpl = defaultFetch,
  timeoutMs = 8000,
  clientInfo = { name: 'brainsheet', version: '2.0.0' }
} = {}) {
  if (!url) throw new Error('缺少 MCP 服务地址')
  const endpoint = trimBaseUrl(url)
  let nextId = 1
  let sessionId = null
  let protocolVersion = null
  let initialized = false

  async function send(method, params, notification = false) {
    const id = notification ? null : nextId++
    const payload = {
      jsonrpc: '2.0',
      method,
      ...(notification ? {} : { id }),
      ...(params === undefined ? {} : { params })
    }
    const headers = {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      ...(sessionId ? { 'Mcp-Session-Id': sessionId } : {}),
      ...(protocolVersion ? { 'MCP-Protocol-Version': protocolVersion } : {})
    }
    let response
    try {
      response = await fetchWithTimeout(fetchImpl, endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload)
      }, timeoutMs)
    } catch (error) {
      if (String(error?.message || '').includes('超时')) throw error
      throw new Error('无法连接 MCP 服务：' + (error?.message || '网络错误'))
    }
    if (!response) throw new Error('MCP 服务未返回响应')
    const sid = response.headers?.get?.('mcp-session-id')
    if (sid) sessionId = sid
    if (notification) {
      if (!response.ok && response.status !== 202 && response.status !== 204) {
        throw new Error('MCP 服务返回错误（HTTP ' + response.status + '）')
      }
      return null
    }
    if (!response.ok) throw new Error('MCP 服务返回错误（HTTP ' + response.status + '）')
    const contentType = response.headers?.get?.('content-type') || ''
    let messages = []
    if (contentType.includes('text/event-stream')) {
      const events = parseSseText(await response.text())
      for (const event of events) {
        try {
          const parsed = JSON.parse(event.data)
          if (Array.isArray(parsed)) messages.push(...parsed)
          else messages.push(parsed)
        } catch {
          // 忽略非 JSON 心跳或注释。
        }
      }
    } else {
      const text = await response.text()
      if (text.trim()) {
        try {
          const parsed = JSON.parse(text)
          messages = Array.isArray(parsed) ? parsed : [parsed]
        } catch {
          throw new Error('MCP 响应格式错误')
        }
      }
    }
    const message = messages.find(item => item && item.id === id) || messages[0]
    if (!message) throw new Error('MCP 服务未返回 JSON-RPC 响应')
    if (message.error) throw new Error(message.error.message || 'MCP 调用失败')
    return message.result ?? null
  }

  async function initialize() {
    const result = await send('initialize', {
      protocolVersion: MCP_PROTOCOL_VERSION,
      capabilities: {},
      clientInfo
    })
    protocolVersion = result?.protocolVersion || MCP_PROTOCOL_VERSION
    try {
      await send('notifications/initialized', undefined, true)
    } catch {
      // 部分服务对 initialized 通知返回 200/202，不阻断后续 tools 调用。
    }
    initialized = true
    return result
  }

  async function ensureInitialized() {
    if (!initialized) await initialize()
  }

  async function listTools() {
    await ensureInitialized()
    const result = await send('tools/list', {})
    return Array.isArray(result?.tools) ? result.tools : []
  }

  async function callTool(name, args = {}) {
    await ensureInitialized()
    return send('tools/call', { name, arguments: args || {} })
  }

  return {
    url: endpoint,
    initialize,
    listTools,
    callTool
  }
}
