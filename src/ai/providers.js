import { ALIBABA_TOKEN_PLAN_CN_BASE_URL } from '#app/ai/proxy'

// 常见厂商的默认接入参数。所有 OpenAI 兼容厂商共用一套协议适配器，Anthropic 单独适配。
export const PROVIDERS = [
  {
    id: 'openai',
    name: 'OpenAI',
    protocol: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini'
  },
  {
    id: 'anthropic',
    name: 'Anthropic（Claude）',
    protocol: 'anthropic',
    baseUrl: 'https://api.anthropic.com',
    model: 'claude-3-5-haiku-latest'
  },
  {
    id: 'deepseek',
    name: 'DeepSeek（深度求索）',
    protocol: 'openai',
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat'
  },
  {
    id: 'moonshot',
    name: 'Moonshot（Kimi）',
    protocol: 'openai',
    baseUrl: 'https://api.moonshot.cn/v1',
    model: 'moonshot-v1-8k'
  },
  {
    id: 'zhipu',
    name: '智谱 GLM',
    protocol: 'openai',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    model: 'glm-4-flash'
  },
  {
    id: 'qwen',
    name: '通义千问（百炼兼容模式）',
    protocol: 'openai',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    model: 'qwen-plus'
  },
  {
    id: 'alibaba-token-plan-cn',
    name: 'Alibaba Token Plan（中国站）',
    protocol: 'openai',
    baseUrl: ALIBABA_TOKEN_PLAN_CN_BASE_URL,
    model: 'qwen3.7-plus'
  },
  {
    id: 'siliconflow',
    name: 'SiliconFlow（硅基流动）',
    protocol: 'openai',
    baseUrl: 'https://api.siliconflow.cn/v1',
    model: 'Qwen/Qwen2.5-7B-Instruct'
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    protocol: 'openai',
    baseUrl: 'https://openrouter.ai/api/v1',
    model: 'openai/gpt-4o-mini'
  },
  {
    id: 'custom',
    name: '自定义（OpenAI 兼容）',
    protocol: 'openai',
    baseUrl: '',
    model: ''
  }
]

export const DEFAULT_PROVIDER_ID = 'openai'

export function getProvider(id) {
  return PROVIDERS.find(provider => provider.id === id) || null
}

export function trimBaseUrl(value) {
  return String(value || '').trim().replace(/\/+$/, '')
}
