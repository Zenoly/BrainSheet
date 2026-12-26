import { escapeHtml as esc } from '#app/components/html'

export const ACCOUNT_KEY = 'brainsheet-account-v1'
export const AVATAR_MAX_BYTES = 1024 * 1024

export function defaultAccount() {
  return {
    nickname:'', avatar:'', passwordHash:'', passwordSalt:'',
    wechat:{ bound:false, id:'' }, updatedAt:0
  }
}

function cleanText(value, max) {
  return typeof value === 'string' ? value.trim().slice(0,max) : ''
}

export function loadAccount(getStorage = () => globalThis.localStorage) {
  try {
    const raw = JSON.parse(getStorage()?.getItem(ACCOUNT_KEY) ?? 'null')
    if (!raw || typeof raw !== 'object') return defaultAccount()
    const base = defaultAccount()
    const avatar = typeof raw.avatar === 'string' && /^data:image\/(png|jpeg|webp|gif);base64,/.test(raw.avatar)
      && raw.avatar.length <= AVATAR_MAX_BYTES * 2 ? raw.avatar : ''
    const wechat = raw.wechat && typeof raw.wechat === 'object'
      ? { bound:raw.wechat.bound === true, id:cleanText(raw.wechat.id,40) }
      : base.wechat
    return {
      nickname:cleanText(raw.nickname,20),
      avatar,
      passwordHash:typeof raw.passwordHash === 'string' ? raw.passwordHash.slice(0,128) : '',
      passwordSalt:typeof raw.passwordSalt === 'string' ? raw.passwordSalt.slice(0,64) : '',
      wechat,
      updatedAt:Number.isFinite(raw.updatedAt) ? raw.updatedAt : 0
    }
  } catch {
    return defaultAccount()
  }
}

export function persistAccount(account, getStorage = () => globalThis.localStorage) {
  try {
    getStorage().setItem(ACCOUNT_KEY, JSON.stringify(account))
    return true
  } catch {
    return false
  }
}

export function sanitizeNickname(raw) {
  const name = cleanText(raw,20)
  return name || null
}

export function validNewPassword(raw) {
  return typeof raw === 'string' && raw.length >= 6 && raw.length <= 64
}

function fallbackHash(text) {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h,16777619) >>> 0
  }
  return h.toString(16).padStart(8,'0')
}

export async function hashPassword(password, salt) {
  const input = String(salt) + ':' + String(password)
  const subtle = globalThis.crypto?.subtle
  if (subtle) {
    const bytes = await subtle.digest('SHA-256', new TextEncoder().encode(input))
    return [...new Uint8Array(bytes)].map(b => b.toString(16).padStart(2,'0')).join('')
  }
  return fallbackHash(input)
}

export async function verifyPassword(password, account) {
  if (!account?.passwordHash) return true
  return await hashPassword(password,account.passwordSalt) === account.passwordHash
}

const TITLES = { avatar:'本地头像', wechat:'绑定微信', nickname:'修改昵称', password:'修改密码' }
export const accountTitle = section => TITLES[section] ?? '账户设置'

export function renderAccountBody(section, account) {
  const a = defaultAccount()
  const data = { ...a, ...(account || {}), wechat:{ ...a.wechat, ...(account?.wechat || {}) } }
  if (section === 'nickname') {
    return '<form class="account-form" id="account-form" data-account-form="nickname">'+
      '<label for="account-nickname">昵称</label>'+
      '<input id="account-nickname" name="nickname" type="text" maxlength="20" autocomplete="nickname" '+
      'value="'+esc(data.nickname)+'" placeholder="请输入 1–20 个字符">'+
      '<p class="account-note">昵称仅保存在本机浏览器，不会自动同步到云端。</p>'+
      '<div class="account-actions"><button type="submit" class="ai-primary">保存昵称</button></div></form>'
  }
  if (section === 'password') {
    const hasPassword = !!data.passwordHash
    return '<form class="account-form" id="account-form" data-account-form="password">'+
      (hasPassword ? '<label for="account-old">当前密码</label>'+
        '<input id="account-old" name="old" type="password" autocomplete="current-password" placeholder="请输入当前密码">' : '')+
      '<label for="account-new">新密码</label>'+
      '<input id="account-new" name="next" type="password" autocomplete="new-password" placeholder="6–64 个字符">'+
      '<label for="account-confirm">确认新密码</label>'+
      '<input id="account-confirm" name="confirm" type="password" autocomplete="new-password" placeholder="再次输入新密码">'+
      '<p class="account-note">当前为单机本地口令，仅保存在本机浏览器，未接入服务端鉴权。</p>'+
      '<div class="account-actions"><button type="submit" class="ai-primary">'+(hasPassword ? '修改密码' : '设置密码')+'</button></div></form>'
  }
  if (section === 'wechat') {
    return '<div class="account-wechat">'+
      (data.wechat.bound
        ? '<p class="account-bound">已绑定微信：'+esc(data.wechat.id || '微信用户')+'</p>'+
          '<p class="account-note">当前为本地绑定状态；微信 OAuth 授权需接入服务端后启用。</p>'+
          '<div class="account-actions"><button type="button" class="ai-ghost" data-account-wechat="unbind">解除绑定</button></div>'
        : '<div class="account-qr" aria-hidden="true">微信二维码占位</div>'+
          '<p class="account-note">微信扫码登录与绑定需接入微信开放平台及服务端，当前可先保存本地绑定信息用于界面演示。</p>'+
          '<form class="account-form" id="account-form" data-account-form="wechat">'+
          '<label for="account-wechat-id">微信昵称或微信号</label>'+
          '<input id="account-wechat-id" name="wechatId" type="text" maxlength="40" placeholder="选填，用于本地展示">'+
          '<div class="account-actions"><button type="submit" class="ai-primary">完成本地绑定</button></div></form>')+
      '</div>'
  }
  return '<div class="account-form">'+
    '<p>从本机选择一张图片作为头像，建议方形、不超过 1 MB。</p>'+
    '<p class="account-note">图片以本地数据形式保存在当前浏览器中，不会上传。</p>'+
    '<div class="account-actions">'+
    '<button type="button" class="ai-primary" data-account-avatar="pick">选择本地图片</button>'+
    (data.avatar ? '<button type="button" class="ai-ghost" data-account-avatar="reset">恢复默认头像</button>' : '')+
    '</div></div>'
}
