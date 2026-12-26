import { createAdapter } from '#app/ai/adapters'
import { getProvider } from '#app/ai/providers'
import { formatTopicContext } from '#app/ai/topic-context'

function defaultFetch(...args) {
  return globalThis.fetch(...args)
}

function activeRecord(saved) {
  return [...(Array.isArray(saved) ? saved : [])]
    .sort((a, b) => (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0))[0] || null
}

// 知识点“AI 实时解析”页的轻量模型调用：只做单轮、无工具、带当前知识点上下文的简短解释。
export function createLightExplainer({
  keyStore,
  adapterFactory = createAdapter,
  fetchImpl = defaultFetch,
  localProxy = false
} = {}) {
  if (!keyStore) throw new Error('AI 解析缺少 KeyStore')

  async function explain({ question, context, signal, onStart, onText } = {}) {
    const text = String(question ?? '').trim()
    if (!text) throw new Error('请先输入问题')
    const record = activeRecord(await keyStore.list())
    if (!record?.apiKey) return null
    const provider = getProvider(record.provider)
    if (!provider) throw new Error('未知的模型厂商')
    const model = String(record.model || provider.model || '').trim()
    if (!model) throw new Error('请先在模型配置中填写模型名称')

    const contextText = formatTopicContext(context, { mode: '单个知识点 AI 解析' })
    const system = [
      '你是《会了吗》的 AI 学习助手，正在对当前知识点做“AI 轻解析”。',
      '请使用简体中文，基于下面的知识点上下文，用简洁白话直接回答用户问题，控制在 150 字以内。',
      '只围绕当前知识点及其直接对比、易混内容作答，不超出所属科目；资料不足时明确说明，不要编造教材页码、真题题号或考试预测。',
      contextText
    ].filter(Boolean).join('\n\n')

    onStart?.({ provider: provider.id, model })
    const adapter = adapterFactory({ ...record, provider: provider.id, model }, { fetchImpl, localProxy })
    const result = await adapter.streamChat({
      model,
      system,
      messages: [{ role: 'user', content: text }],
      tools: [],
      signal,
      onText
    })
    return {
      text: String(result?.content ?? ''),
      provider: provider.id,
      model
    }
  }

  return { explain }
}
