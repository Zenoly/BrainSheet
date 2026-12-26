// 生产环境默认从 CDN 拉取 SKILL 清单；开发服务或自定义部署可在构建时替换。
export const DEFAULT_SKILL_CDN =
  'https://cdn.jsdelivr.net/gh/kisum9/BrainSheet@main/data/skills.json'
export const DEFAULT_SKILL_TTL_MS = 30000
export const AGENT_MAX_STEPS = 6

export const AI_DB_NAME = 'brainsheet-ai'
export const AI_KEY_STORE = 'keys'
