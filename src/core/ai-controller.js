import {
  PROVIDERS,
  DEFAULT_PROVIDER_ID,
  getProvider
} from '#app/ai/providers'
import {
  renderKeyBody,
  renderKeyProviderNote,
  renderAgentBase,
  renderAgentContext,
  renderSkillSummary,
  renderSkillStatus,
  renderAgentEmpty,
  fillModelOptions
} from '#app/components/ai'
import { formatTopicContext } from '#app/ai/topic-context'

export function createAiController({
  keyStore,
  skillEngine,
  agent,
  buildTopicContext = null,
  notify = () => {},
  onAccountAction = null,
  document: doc = globalThis.document
} = {}) {
  const $ = id => doc.getElementById(id)
  const userBtn = $('user-btn')
  const userMenu = $('user-menu')
  const keyDialog = $('api-key-dialog')
  const keyBody = $('api-key-body')
  const agentDialog = $('agent-dialog')
  const agentBody = $('agent-body')
  if (!userBtn || !userMenu || !keyDialog || !keyBody || !agentDialog || !agentBody) {
    return { openKeys: async () => {}, openAgent: async () => {} }
  }

  let saved = []
  let keyProvider = DEFAULT_PROVIDER_ID
  let keyLoaded = false
  let storageError = ''
  let agentShellReady = false
  let agentContext = null
  let contextKey = ''
  let conversation = []
  let busy = false
  let abort = null
  let skillStatus = null

  const sortedSaved = () => {
    const order = PROVIDERS.map(provider => provider.id)
    return [...saved].sort((a, b) => order.indexOf(a.provider) - order.indexOf(b.provider))
  }

  const activeRecord = () => {
    if (!saved.length) return null
    return [...saved].sort((a, b) => (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0))[0]
  }

  async function loadSaved() {
    try {
      saved = await keyStore.list()
      storageError = ''
    } catch (error) {
      saved = []
      storageError = String(error?.message || '无法读取 IndexedDB')
    }
    keyLoaded = true
  }

  function closeUserMenu() {
    userMenu.hidden = true
    userBtn.setAttribute('aria-expanded', 'false')
  }

  function toggleUserMenu() {
    const opening = userMenu.hidden
    userMenu.hidden = !opening
    userBtn.setAttribute('aria-expanded', String(opening))
    if (opening) userMenu.querySelector('button')?.focus()
  }

  /* ---------- API Key 弹窗 ---------- */

  function renderKey() {
    keyBody.innerHTML = renderKeyBody({
      saved: sortedSaved(),
      selected: keyProvider,
      storageError
    })
    const record = saved.find(item => item.provider === keyProvider)
    fillModelOptions($('key-models'), record?.models || [])
  }

  function setKeyStatus(text, kind = '') {
    const status = $('key-status')
    if (!status) return
    status.textContent = text
    status.className = 'ai-status' + (kind ? ' ' + kind : '')
  }

  function onKeyProviderChange(value) {
    const provider = getProvider(value) || PROVIDERS[0]
    keyProvider = provider.id
    const record = saved.find(item => item.provider === keyProvider)
    const base = $('key-base')
    const model = $('key-model')
    const keyInput = $('key-value')
    if (base) base.value = record?.baseUrl ?? provider.baseUrl ?? ''
    if (model) model.value = record?.model ?? provider.model ?? ''
    if (keyInput) keyInput.placeholder = record ? '已保存，输入新 Key 可替换' : '粘贴你的 API Key'
    const note = $('key-provider-note')
    if (note) note.innerHTML = renderKeyProviderNote(provider.id)
    fillModelOptions($('key-models'), record?.models || [])
    setKeyStatus('')
  }

  async function openKeys() {
    if (agentDialog.open) agentDialog.close()
    await loadSaved()
    renderKey()
    if (!keyDialog.open) keyDialog.showModal()
    $('key-provider')?.focus()
    refreshAgentMeta()
  }

  async function saveKey() {
    const provider = $('key-provider')?.value || ''
    const apiKey = $('key-value')?.value.trim() || ''
    const baseUrl = $('key-base')?.value.trim() || ''
    const model = $('key-model')?.value.trim() || ''
    if (!apiKey) {
      setKeyStatus('请输入 API Key', 'error')
      $('key-value')?.focus()
      return
    }
    const submit = $('key-submit')
    if (submit) {
      submit.disabled = true
      submit.textContent = '验证中…'
    }
    setKeyStatus('正在通过模型列表验证 API Key…')
    try {
      const record = await keyStore.save({ provider, apiKey, baseUrl, model })
      await loadSaved()
      keyProvider = record.provider
      renderKey()
      setKeyStatus(
        '已保存并通过验证' + (record.models?.length ? '（' + record.models.length + ' 个模型可用）' : ''),
        'success'
      )
      notify('模型配置已保存并通过验证')
      refreshAgentMeta()
    } catch (error) {
      if (submit) {
        submit.disabled = false
        submit.textContent = '验证并保存'
      }
      setKeyStatus(String(error?.message || '保存失败'), 'error')
    }
  }

  async function deleteKey(provider) {
    try {
      await keyStore.remove(provider)
      await loadSaved()
      if (keyProvider === provider) keyProvider = DEFAULT_PROVIDER_ID
      renderKey()
      notify('已删除模型配置')
      refreshAgentMeta()
      if (agentShellReady && agentDialog.open && !saved.length) {
        updateAgentControls()
      }
    } catch (error) {
      notify(String(error?.message || '删除失败'))
    }
  }

  /* ---------- Agent 对话弹窗 ---------- */

  function parseSkillError(error) {
    skillStatus = {
      source: 'none',
      version: '',
      skills: [],
      error: String(error?.message || 'SKILL 加载失败')
    }
    paintSkills()
  }

  function paintSkills() {
    const box = $('agent-skills')
    if (box) box.innerHTML = skillStatus ? renderSkillStatus(skillStatus) : ''
    const summary = $('agent-skill-summary')
    if (summary) summary.textContent = renderSkillSummary(skillStatus)
  }

  async function loadSkills(force = false) {
    const box = $('agent-skills')
    const refreshButton = $('agent-refresh-skills')
    if (box) box.innerHTML = renderSkillStatus(null, true)
    const summary = $('agent-skill-summary')
    if (summary) summary.textContent = renderSkillSummary(null, true)
    if (refreshButton) refreshButton.disabled = true
    try {
      if (force) await skillEngine.refresh()
      else await skillEngine.load()
      skillStatus = skillEngine.status()
      paintSkills()
    } catch (error) {
      parseSkillError(error)
    } finally {
      if (refreshButton) refreshButton.disabled = false
    }
  }

  function renderWelcome() {
    const box = $('agent-messages')
    if (box) box.innerHTML = renderAgentEmpty(saved.length > 0, agentContext)
  }

  function paintAgentContext() {
    const box = $('agent-context')
    if (box) box.innerHTML = renderAgentContext(agentContext)
    const title = $('agent-title')
    if (title) title.textContent = 'AI 详解'
  }

  function paintAgentModel() {
    const info = $('agent-model-info')
    if (!info) return
    const record = activeRecord()
    info.textContent = record
      ? '当前模型：' + (getProvider(record.provider)?.name || record.provider) +
        ' · ' + (record.model || '未设置模型')
      : '尚未配置模型'
  }

  function scrollMessages() {
    const box = $('agent-messages')
    if (box) box.scrollTop = box.scrollHeight
  }

  function appendBubble(role, text) {
    const box = $('agent-messages')
    const bubble = doc.createElement('div')
    bubble.className = 'agent-msg ' + role
    bubble.textContent = text
    box.append(bubble)
    scrollMessages()
    return bubble
  }

  function appendNotice(text, kind = 'info') {
    const box = $('agent-messages')
    if (!box) return null
    const notice = doc.createElement('div')
    notice.className = 'agent-notice ' + kind
    notice.textContent = text
    if (kind === 'error') notice.setAttribute('role', 'alert')
    box.append(notice)
    scrollMessages()
    return notice
  }

  function updateAgentControls() {
    if (!agentShellReady) return
    const input = $('agent-input')
    const send = $('agent-send')
    const hasKey = saved.length > 0
    if (input) input.disabled = busy || !hasKey
    if (send) {
      send.disabled = busy || !hasKey
      send.textContent = busy ? '生成中…' : '发送'
    }
  }

  async function refreshAgentMeta() {
    await loadSaved()
    if (!agentShellReady) return
    paintAgentModel()
    const box = $('agent-messages')
    if (box && !conversation.length) renderWelcome()
    updateAgentControls()
  }

  function bindAgentEvents() {
    $('agent-refresh-skills')?.addEventListener('click', () => {
      loadSkills(true)
    })
    $('agent-form')?.addEventListener('submit', event => {
      event.preventDefault()
      sendMessage()
    })
    $('agent-input')?.addEventListener('keydown', event => {
      if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
        event.preventDefault()
        sendMessage()
      }
    })
    agentDialog.addEventListener('close', () => {
      if (abort) abort.abort()
    })
  }

  function ensureAgentShell() {
    if (agentShellReady) return
    agentBody.innerHTML = renderAgentBase()
    agentShellReady = true
    bindAgentEvents()
  }

  async function openAgent({ topicId = null } = {}) {
    if (keyDialog.open) keyDialog.close()
    let nextContext = null
    if (topicId && typeof buildTopicContext === 'function') {
      try {
        nextContext = buildTopicContext(topicId)
      } catch {
        nextContext = null
      }
    }
    const nextKey = nextContext ? nextContext.kind + ':' + nextContext.id : ''
    if (nextKey !== contextKey) {
      // 切换知识点或切回通用助手时开启新会话，避免上一张卡的内容混入提示词。
      conversation = []
      agentContext = nextContext
      contextKey = nextKey
    } else {
      agentContext = nextContext
    }
    ensureAgentShell()
    await loadSaved()
    paintAgentModel()
    paintAgentContext()
    const box = $('agent-messages')
    if (box && !conversation.length) {
      box.replaceChildren()
      renderWelcome()
    }
    updateAgentControls()
    if (!agentDialog.open) agentDialog.showModal()
    loadSkills(false)
    $('agent-input')?.focus()
  }

  async function sendMessage(overrideText = null) {
    if (busy) return
    const input = $('agent-input')
    const text = String(overrideText ?? input?.value ?? '').trim()
    if (!text) return
    const record = activeRecord()
    if (!record) {
      notify('请先配置模型')
      await openKeys()
      return
    }
    const model = record.model
    if (!model) {
      notify('请先在模型配置中填写模型名称')
      await openKeys()
      return
    }
    const box = $('agent-messages')
    if (box && !conversation.length) box.replaceChildren()
    const userBubble = appendBubble('user', text)
    const assistantBubble = appendBubble('assistant', '')
    assistantBubble.classList.add('streaming')
    conversation.push({ role: 'user', content: text })
    input.value = ''
    busy = true
    abort = new AbortController()
    updateAgentControls()
    let answer = ''
    let toolLine = null
    try {
      const result = await agent.run({
        providerId: record.provider,
        model,
        messages: conversation,
        context: agentContext ? formatTopicContext(agentContext) : '',
        signal: abort.signal,
        onEvent: event => {
          if (!event) return
          if (event.type === 'skills') {
            skillStatus = event.status
            paintSkills()
          } else if (event.type === 'delta') {
            answer += event.text
            assistantBubble.textContent = answer
            scrollMessages()
          } else if (event.type === 'tool') {
            if (!toolLine) {
              toolLine = doc.createElement('div')
              toolLine.className = 'agent-tool'
              box.append(toolLine)
            }
            if (event.status === 'start') {
              toolLine.textContent = '正在调用 Skill 工具：' + event.name + '…'
            } else if (event.status === 'done') {
              toolLine.textContent = '已调用 Skill 工具：' + event.name
            } else {
              toolLine.textContent = 'Skill 工具 ' + event.name + ' 返回错误'
            }
            scrollMessages()
          }
        }
      })
      const finalText = String(result?.text ?? answer)
      assistantBubble.textContent = finalText || '（模型没有返回文本内容）'
      assistantBubble.classList.remove('streaming')
      conversation.push({ role: 'assistant', content: finalText })
    } catch (error) {
      assistantBubble.classList.remove('streaming')
      if (error?.name === 'AbortError') {
        if (answer) {
          assistantBubble.textContent = answer
          conversation.push({ role: 'assistant', content: answer })
        } else {
          assistantBubble.remove()
          userBubble.remove()
          conversation.pop()
        }
        appendNotice('已停止生成', 'info')
      } else {
        assistantBubble.remove()
        userBubble.remove()
        conversation.pop()
        if (input && !input.value) input.value = text
        appendNotice('生成失败：' + String(error?.message || '未知错误'), 'error')
      }
    } finally {
      if (toolLine) toolLine.remove()
      busy = false
      abort = null
      updateAgentControls()
      scrollMessages()
    }
  }

  /* ---------- 顶栏用户菜单与全局事件 ---------- */

  doc.addEventListener('click', event => {
    const target = event.target
    const closest = selector => target?.closest?.(selector)
    if (closest('#user-btn')) {
      toggleUserMenu()
      return
    }
    if (!userMenu.hidden && !closest('#user-wrap')) closeUserMenu()
    if (closest('#user-menu [data-mode="saved"]')) closeUserMenu()
    if (closest('[data-account]')) {
      event.preventDefault()
      closeUserMenu()
      onAccountAction?.(closest('[data-account]').dataset.account)
      return
    }
    if (closest('[data-key-open]')) {
      event.preventDefault()
      closeUserMenu()
      openKeys()
      return
    }
    const topicButton = closest('[data-topic-ai]')
    if (topicButton) {
      event.preventDefault()
      event.stopPropagation()
      closeUserMenu()
      const detail = doc.getElementById('detail')
      if (detail?.open) detail.close()
      const reciteDialog = doc.getElementById('recite-dialog')
      if (reciteDialog?.open) reciteDialog.close()
      openAgent({ topicId: topicButton.dataset.topicAi })
      return
    }
    const promptButton = closest('[data-agent-prompt]')
    if (promptButton) {
      event.preventDefault()
      event.stopPropagation()
      sendMessage(promptButton.dataset.agentPrompt)
      return
    }
    const deleteButton = closest('[data-key-delete]')
    if (deleteButton) {
      event.preventDefault()
      deleteKey(deleteButton.dataset.keyDelete)
      return
    }
    if (target === keyDialog) {
      const rect = keyDialog.getBoundingClientRect()
      if (event.clientX < rect.left || event.clientX > rect.right ||
        event.clientY < rect.top || event.clientY > rect.bottom) keyDialog.close()
      return
    }
    if (target === agentDialog) {
      const rect = agentDialog.getBoundingClientRect()
      if (event.clientX < rect.left || event.clientX > rect.right ||
        event.clientY < rect.top || event.clientY > rect.bottom) agentDialog.close()
    }
  })

  doc.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !userMenu.hidden) {
      closeUserMenu()
      userBtn.focus()
    }
  })

  keyBody.addEventListener('change', event => {
    if (event.target?.id === 'key-provider') onKeyProviderChange(event.target.value)
  })
  keyBody.addEventListener('submit', event => {
    if (event.target?.id !== 'key-form') return
    event.preventDefault()
    saveKey()
  })

  refreshAgentMeta()

  return {
    openKeys,
    openAgent,
    refresh: () => loadSaved()
  }
}
