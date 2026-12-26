import { escapeHtml as esc } from '#app/components/html'
import { PROVIDERS, getProvider, DEFAULT_PROVIDER_ID } from '#app/ai/providers'

function providerName(id) {
  return getProvider(id)?.name || id || '未知厂商'
}

function providerOptions(selected) {
  return PROVIDERS.map(provider =>
    '<option value="' + esc(provider.id) + '"' + (provider.id === selected ? ' selected' : '') + '>' +
    esc(provider.name) + '</option>'
  ).join('')
}

function activeSavedRecord(saved) {
  return [...saved].sort((a, b) => (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0))[0] || null
}

function savedRows(saved) {
  if (!saved.length) return '<p class="note">尚未保存模型配置。</p>'
  const active = activeSavedRecord(saved)
  return saved.map(record => {
    const date = Number(record.updatedAt)
    const when = Number.isFinite(date) && date > 0
      ? new Date(date).toLocaleString('zh-CN', { hour12: false })
      : ''
    const isActive = active && active.provider === record.provider
    return '<div class="ai-saved-row">' +
      '<div><strong>' + esc(providerName(record.provider)) +
      (isActive ? ' <span class="ai-current-tag">AI 解析使用</span>' : '') + '</strong>' +
      '<span>' + esc(record.model || '未设置模型') + (when ? ' · ' + esc(when) : '') + '</span></div>' +
      '<button type="button" class="ai-ghost ai-danger" data-key-delete="' + esc(record.provider) + '">删除</button>' +
      '</div>'
  }).join('')
}

export function renderKeyProviderNote(providerId) {
  const provider = getProvider(providerId) || PROVIDERS[0]
  if (provider.id !== 'alibaba-token-plan-cn') return ''
  return '<p class="note" id="key-proxy-note">Alibaba Token Plan（中国站）不允许浏览器直接跨域访问。通过 npm start 打开页面时会自动经本机同源代理转发；离线双击 HTML 时无法使用，请改用百炼按量付费或自定义支持跨域的网关地址。</p>'
}

export function renderKeyBody({ saved = [], selected = DEFAULT_PROVIDER_ID, storageError = '' } = {}) {
  const provider = getProvider(selected) || PROVIDERS[0]
  const record = saved.find(item => item.provider === provider.id)
  const baseUrl = record?.baseUrl ?? provider.baseUrl
  const model = record?.model ?? provider.model
  return [
    '<div class="ai-head-note">',
    '<p>用于知识点“AI 解析”的模型服务。保存前会先用一次轻量的 <code>models</code> 请求验证，通过后才写入本机 IndexedDB。</p>',
    '<p class="note">厂商决定接口地址与协议，模型名称决定实际回答的模型；最近保存的配置会用于下一次 AI 解析。API Key 只保存在本机 IndexedDB，不会写入 localStorage；Alibaba Token Plan（中国站）经本机服务转发，其余厂商由浏览器直连。</p>',
    '<div id="key-provider-note">' + renderKeyProviderNote(provider.id) + '</div>',
    '</div>',
    storageError ? '<p class="ai-status error" role="alert">' + esc(storageError) + '</p>' : '',
    '<form id="key-form" class="ai-form" autocomplete="off">',
    '<label class="ai-field"><span>模型厂商</span>',
    '<select id="key-provider" name="provider">' + providerOptions(provider.id) + '</select></label>',
    '<label class="ai-field"><span>API Key</span>',
    '<input id="key-value" name="apiKey" type="password" placeholder="' +
      (record ? '已保存，输入新 Key 可替换' : '粘贴你的 API Key') +
      '" autocomplete="new-password" autocapitalize="off" spellcheck="false" required></label>',
    '<div class="ai-field-row">',
    '<label class="ai-field"><span>API 地址</span>',
    '<input id="key-base" name="baseUrl" placeholder="https://api.example.com/v1" value="' + esc(baseUrl) +
      '" autocomplete="off" autocapitalize="off" spellcheck="false"></label>',
    '<label class="ai-field"><span>模型名称</span>',
    '<input id="key-model" name="model" list="key-models" placeholder="模型名称" value="' + esc(model) +
      '" autocomplete="off" autocapitalize="off" spellcheck="false"></label>',
    '<datalist id="key-models"></datalist>',
    '</div>',
    '<div class="ai-actions">',
    '<button type="submit" class="ai-primary" id="key-submit">验证并保存</button>',
    '<span id="key-status" class="ai-status" role="status" aria-live="polite"></span>',
    '</div>',
    '</form>',
    '<section class="ai-saved" aria-label="已配置的模型">',
    '<h3>已配置的模型</h3>',
    '<div id="key-saved-list">' + savedRows(saved) + '</div>',
    '</section>'
  ].join('')
}

export function fillModelOptions(datalist, models) {
  if (!datalist) return
  datalist.replaceChildren()
  for (const model of models || []) {
    const option = document.createElement('option')
    option.value = String(model)
    datalist.append(option)
  }
}

export function renderAgentBase() {
  return [
    '<div class="agent-shell">',
    '<div class="agent-toolbar">',
    '<span class="agent-model-info" id="agent-model-info" aria-live="polite">尚未配置模型</span>',
    '<button type="button" class="ai-ghost" data-key-open>模型配置</button>',
    '</div>',
    '<div id="agent-context" class="agent-context-wrap"></div>',
    '<details class="agent-skill-panel" id="agent-skill-panel">',
    '<summary><span id="agent-skill-summary">正在加载技能…</span></summary>',
    '<div class="agent-skill-body">',
    '<p class="agent-skill-note">这些技能会自动注入当前对话，约束回答范围与风格；从 CDN 更新可获取最新技能说明。</p>',
    '<div id="agent-skills" class="agent-skills" aria-live="polite"></div>',
    '<button type="button" class="ai-ghost" id="agent-refresh-skills" title="重新从 CDN 拉取 Skill">从 CDN 更新技能</button>',
    '</div>',
    '</details>',
    '<div id="agent-messages" class="agent-messages" aria-live="polite"></div>',
    '<form id="agent-form" class="agent-form">',
    '<textarea id="agent-input" rows="2" maxlength="4000" placeholder="问点什么…（Enter 发送，Shift+Enter 换行）" aria-label="输入问题"></textarea>',
    '<button type="submit" class="ai-primary" id="agent-send">发送</button>',
    '</form>',
    '<p class="agent-foot">API Key 仅保存在本机 IndexedDB；对话发往当前模型厂商（Alibaba Token Plan 中国站经本机服务转发），技能由运行时自动注入。</p>',
    '</div>'
  ].join('')
}

export function renderSkillSummary(status, loading = false) {
  if (loading) return '正在加载技能…'
  if (!status) return '技能未加载'
  const count = (status.skills || []).length
  const source = status.source === 'cdn'
    ? 'CDN 实时'
    : status.source === 'fallback' ? '内置基线' : '未加载'
  return '已加载 ' + count + ' 个技能 · ' + source + (status.error ? ' · 更新失败' : '')
}

export function renderSkillStatus(status, loading = false) {
  if (loading) return '<span class="skill-chip muted">正在加载技能…</span>'
  if (!status) return ''
  const sourceLabel = status.source === 'cdn'
    ? 'CDN 实时加载'
    : status.source === 'fallback' ? '内置基线数据' : '未加载'
  const parts = [
    '<span class="skill-source ' + esc(status.source || 'none') + '">技能 · ' + esc(sourceLabel) +
      (status.version ? ' · v' + esc(status.version) : '') + '</span>'
  ]
  for (const skill of status.skills || []) {
    parts.push('<span class="skill-chip" title="' + esc(skill.description || skill.id) + '">' +
      esc(skill.name || skill.id) +
      (skill.mcpTools?.length ? ' · MCP ' + skill.mcpTools.length : '') + '</span>')
  }
  if (status.error) {
    parts.push('<span class="skill-warning" role="status">CDN 更新失败，已使用' +
      (status.source === 'fallback' ? '内置基线' : '上次加载版本') + '：' + esc(status.error) + '</span>')
  }
  return parts.join('')
}

export function renderAgentContext(context) {
  if (!context) return ''
  const kindLabel = context.kind === 'summary' ? '综合归纳' : '单个知识点'
  const chapter = context.chapterName ? ' · ' + context.chapterName : ''
  return [
    '<div class="agent-context" role="status">',
    '<div class="agent-context-main">',
    '<span class="agent-context-badge">AI 详解</span>',
    '<strong>' + esc(context.title || '') + '</strong>',
    '<span>' + esc(context.subject || '') + esc(chapter) + '</span>',
    '</div>',
    '<p>当前为' + kindLabel + '模式，仅围绕本科目中的当前内容及相关对比、易混内容作答。</p>',
    '</div>'
  ].join('')
}

export function renderAgentEmpty(hasKey, context = null) {
  if (!hasKey) {
    return [
      '<div class="agent-empty">',
      '<div class="agent-empty-icon">🔑</div>',
      '<h3>先配置模型</h3>',
      '<p>在“模型配置”中选择厂商并填写 API Key，支持 OpenAI、Anthropic、DeepSeek、Kimi、智谱、通义千问、Alibaba Token Plan 等常见厂商。配置只保存在本机浏览器。</p>',
      context ? '<p class="agent-context-hint">配置后即可围绕「' + esc(context.title || '') + '」进行 AI 详解。</p>' : '',
      '<button type="button" class="ai-primary" data-key-open>去配置模型</button>',
      '</div>'
    ].join('')
  }
  if (context) {
    const prompts = (Array.isArray(context.quickPrompts) ? context.quickPrompts : [])
      .filter(prompt => typeof prompt === 'string' && prompt.trim())
      .map(prompt => '<button type="button" class="agent-prompt" data-agent-prompt="' +
        esc(prompt) + '">' + esc(prompt) + '</button>')
      .join('')
    return [
      '<div class="agent-empty agent-empty-context">',
      '<h3>关于「' + esc(context.title || '') + '」，想了解什么？</h3>',
      '<p>AI 会只围绕' + esc(context.subject || '当前科目') +
        '中的当前内容，以及相关对比和易混内容作答。</p>',
      prompts ? '<div class="agent-prompts">' + prompts + '</div>' : '',
      '</div>'
    ].join('')
  }
  return [
    '<div class="agent-empty">',
    '<div class="agent-empty-icon">✦</div>',
    '<h3>AI 详解能力已保留</h3>',
    '<p>当前界面不再提供额外入口；知识点详情中的“AI 解析”页会在本地解析后追加 AI 轻解析。</p>',
    '</div>'
  ].join('')
}
