// 需要通过本机 Node 服务同源转发的厂商。前后端共用同一份地址映射，避免配置漂移。
export const ALIBABA_TOKEN_PLAN_CN_BASE_URL =
  'https://token-plan.cn-beijing.maas.aliyuncs.com/compatible-mode/v1'
export const ALIBABA_TOKEN_PLAN_CN_PROXY_PATH = '/api/ai/alibaba-token-plan-cn'

export const AI_PROXY_TARGETS = Object.freeze({
  'alibaba-token-plan-cn': Object.freeze({
    label: 'Alibaba Token Plan（中国站）',
    baseUrl: ALIBABA_TOKEN_PLAN_CN_BASE_URL,
    proxyPath: ALIBABA_TOKEN_PLAN_CN_PROXY_PATH
  })
})

// 本机代理只开放实际需要的只读模型列表与流式对话两个子路径。
export const AI_PROXY_ROUTES = Object.freeze({
  '/models': 'GET',
  '/chat/completions': 'POST'
})

export function normalizeBaseUrl(value) {
  return String(value || '').trim().replace(/\/+$/, '')
}

// 只有仍使用预设地址的厂商才走代理；用户改成自定义 CORS 网关地址时保持直连。
export function proxyPathFor(providerId, baseUrl) {
  const target = AI_PROXY_TARGETS[providerId]
  if (!target) return ''
  return normalizeBaseUrl(baseUrl) === target.baseUrl ? target.proxyPath : ''
}
