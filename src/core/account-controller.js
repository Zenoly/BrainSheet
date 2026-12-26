import {
  loadAccount, persistAccount, sanitizeNickname, validNewPassword,
  hashPassword, verifyPassword, accountTitle, renderAccountBody, AVATAR_MAX_BYTES
} from '#app/core/account'
import { icon } from '#app/components/icons'
import { escapeHtml as esc } from '#app/components/html'

export function createAccountController({
  notify = () => {},
  getStorage = () => globalThis.localStorage,
  document: doc = globalThis.document
} = {}) {
  const btn = doc.getElementById('user-btn')
  const menu = doc.getElementById('user-menu')
  const dialog = doc.getElementById('account-dialog')
  const body = doc.getElementById('account-body')
  const title = doc.getElementById('account-title')
  const fileInput = doc.getElementById('avatar-input')
  const nameNode = doc.getElementById('user-menu-name')
  const avatarNode = doc.getElementById('user-menu-avatar')
  const wechatNode = doc.getElementById('user-menu-wechat')
  if (!btn || !menu || !dialog || !body || !title || !fileInput) {
    return { handle: () => {}, paint: () => {}, open: () => {} }
  }

  let account = loadAccount(getStorage)

  const avatarFit = size => 'width:'+size+'px;height:'+size+'px;object-fit:cover;object-position:center;display:block;border-radius:50%'

  function paint() {
    const avatarImg = size => '<img src="'+esc(account.avatar)+'" alt="" width="'+size+'" height="'+size+'" style="'+avatarFit(size)+'">'
    btn.innerHTML = account.avatar ? avatarImg(34) : icon('user',20)
    btn.classList.toggle('has-avatar', !!account.avatar)
    avatarNode.innerHTML = account.avatar ? avatarImg(32) : icon('user',20)
    nameNode.textContent = account.nickname || '未设置昵称'
    wechatNode.hidden = !account.wechat.bound
  }

  function save() {
    if (!persistAccount(account,getStorage)) notify('账户设置仅保留至本次关闭')
    paint()
  }

  function open(section) {
    title.textContent = accountTitle(section)
    body.innerHTML = renderAccountBody(section,account)
    body.dataset.section = section
    if (!dialog.open) dialog.showModal()
    body.querySelector('input')?.focus()
  }

  function readAvatar(file) {
    if (!file) return
    if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)) {
      notify('请选择 PNG、JPG、WebP 或 GIF 图片')
      return
    }
    if (file.size > AVATAR_MAX_BYTES) {
      notify('图片不能超过 1 MB')
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result !== 'string') { notify('读取头像失败'); return }
      account.avatar = reader.result
      account.updatedAt = Date.now()
      save()
      notify('头像已更新')
    }
    reader.onerror = () => notify('读取头像失败')
    reader.readAsDataURL(file)
  }

  fileInput.addEventListener('change',() => {
    readAvatar(fileInput.files?.[0])
    fileInput.value = ''
  })

  body.addEventListener('click',event => {
    const button = event.target?.closest?.('button')
    if (!button) return
    if (button.dataset.accountAvatar === 'pick') {
      fileInput.click()
    } else if (button.dataset.accountAvatar === 'reset') {
      account.avatar = ''
      account.updatedAt = Date.now()
      save()
      notify('已恢复默认头像')
      if (dialog.open) open('avatar')
    } else if (button.dataset.accountWechat === 'unbind') {
      account.wechat = { bound:false, id:'' }
      account.updatedAt = Date.now()
      save()
      open('wechat')
      notify('已解除微信绑定')
    }
  })

  body.addEventListener('submit',async event => {
    const form = event.target
    if (!form?.matches?.('[data-account-form]')) return
    event.preventDefault()
    const kind = form.dataset.accountForm
    const data = new FormData(form)
    if (kind === 'nickname') {
      const name = sanitizeNickname(data.get('nickname'))
      if (!name) { notify('请输入 1–20 个字符的昵称'); return }
      account.nickname = name
      account.updatedAt = Date.now()
      save()
      dialog.close()
      notify('昵称已更新')
    } else if (kind === 'password') {
      const next = String(data.get('next') ?? '')
      const confirm = String(data.get('confirm') ?? '')
      if (!validNewPassword(next)) { notify('密码需为 6–64 个字符'); return }
      if (next !== confirm) { notify('两次输入的密码不一致'); return }
      if (account.passwordHash && !(await verifyPassword(String(data.get('old') ?? ''),account))) {
        notify('当前密码不正确')
        return
      }
      account.passwordSalt = String(Date.now()) + ':' + Math.random().toString(36).slice(2,10)
      account.passwordHash = await hashPassword(next,account.passwordSalt)
      account.updatedAt = Date.now()
      save()
      dialog.close()
      notify('密码已更新')
    } else if (kind === 'wechat') {
      account.wechat = {
        bound:true,
        id:String(data.get('wechatId') ?? '').trim().slice(0,40) || '微信用户'
      }
      account.updatedAt = Date.now()
      save()
      open('wechat')
      notify('已保存本地微信绑定信息')
    }
  })

  dialog.addEventListener('click',event => {
    if (event.target !== dialog) return
    const { left,right,top,bottom } = dialog.getBoundingClientRect()
    if (event.clientX < left || event.clientX > right ||
      event.clientY < top || event.clientY > bottom) dialog.close()
  })

  function handle(action) {
    if (action === 'avatar') fileInput.click()
    else if (['wechat','nickname','password','avatar'].includes(action)) open(action)
  }

  paint()
  return { handle, paint, open, getAccount: () => ({ ...account }) }
}
