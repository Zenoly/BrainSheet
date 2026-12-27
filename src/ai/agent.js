import { createAdapter } from '#app/ai/adapters'
import { getProvider } from '#app/ai/providers'
import { AGENT_MAX_STEPS } from '#app/ai/config'

function defaultFetch(...args) {
  return globalThis.fetch(...args)
}

function parseArgs(value) {
  if (value && typeof value === 'object' && !Array.isArray(value)) return value
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value)
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed
    } catch {
      return {}
    }
  }
  return {}
}

export function createAgent({
  keyStore,
  skillEngine,
  adapterFactory = createAdapter,
  fetchImpl = defaultFetch,
  localProxy = false,
  maxSteps = AGENT_MAX_STEPS
} = {}) {
  if (!keyStore) throw new Error('Agent 缺少 KeyStore')
  if (!skillEngine) throw new Error('Agent 缺少 Skill 引擎')

  async function run({
    providerId,
    model,
    messages = [],
    context = '',
    task = null,
    skillIds = null,
    maxTokens = null,
    signal,
    onEvent = () => {}
  } = {}) {
    const provider = getProvider(providerId)
    if (!provider) throw new Error('未知的模型厂商')
    const record = await keyStore.get(providerId)
    if (!record?.apiKey) {
      throw new Error('请先在右上角“模型配置”中配置 ' + provider.name + ' 的密钥')
    }
    // 每次对话都强制刷新 SKILL 数据源（失败则沿用上次成功版本/内置基线），再注入系统提示词。
    await skillEngine.load({ force: true })
    const status = skillEngine.status()
    const system = skillEngine.getSystemPrompt({
      context: typeof context === 'string' ? context : '',
      task,
      skillIds
    })
    const tools = skillEngine.listTools(skillIds)
    onEvent({ type: 'skills', status })

    const adapter = adapterFactory({
      ...record,
      provider: providerId,
      model: String(model || record.model || provider.model || '').trim()
    }, { fetchImpl, localProxy })
    const history = messages.map(message => ({
      role: message.role,
      content: String(message.content ?? ''),
      ...(message.toolCalls ? { toolCalls: message.toolCalls.map(call => ({ ...call })) } : {}),
      ...(message.toolCallId ? { toolCallId: message.toolCallId } : {})
    }))

    for (let step = 1; step <= maxSteps; step++) {
      const assistant = await adapter.streamChat({
        model: String(model || record.model || provider.model || '').trim(),
        system,
        messages: history,
        tools,
        signal,
        ...(Number.isFinite(maxTokens) && maxTokens > 0 ? { maxTokens } : {}),
        onText: text => {
          if (text) onEvent({ type: 'delta', text })
        }
      })
      const content = String(assistant?.content ?? '')
      const toolCalls = Array.isArray(assistant?.toolCalls) ? assistant.toolCalls : []
      if (!toolCalls.length) {
        history.push({ role: 'assistant', content })
        return { text: content, messages: history, steps: step, skills: status }
      }
      history.push({ role: 'assistant', content, toolCalls })
      for (const call of toolCalls) {
        const id = call.id || 'call_' + step
        const name = call.name || ''
        const args = parseArgs(call.arguments)
        onEvent({ type: 'tool', status: 'start', id, name, arguments: args })
        const result = await skillEngine.callTool(name, args)
        const isError = !!result?.isError
        onEvent({
          type: 'tool',
          status: isError ? 'error' : 'done',
          id,
          name,
          ...(isError ? { error: result?.text || '工具调用失败' } : {})
        })
        history.push({
          role: 'tool',
          toolCallId: id,
          name,
          content: isError ? '工具返回错误：' + String(result?.text || '未知错误') : String(result?.text ?? '')
        })
      }
    }
    throw new Error('Agent 工具调用步数超过上限，已停止')
  }

  return { run }
}
