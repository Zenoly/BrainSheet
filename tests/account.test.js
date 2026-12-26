import test from 'node:test'
import assert from 'node:assert/strict'
import { read } from '../scripts/data.mjs'
import { buildPage } from '../scripts/build.mjs'
import {
  ACCOUNT_KEY, AVATAR_MAX_BYTES, defaultAccount, loadAccount, persistAccount,
  sanitizeNickname, validNewPassword, hashPassword, verifyPassword,
  accountTitle, renderAccountBody
} from '#app/core/account'

test('账户设置下拉框接管头像与我的收藏，导航不再保留收藏入口', () => {
  const html = read('src/components/shell.html')
  const nav = html.match(/<nav id="nav">[\s\S]*?<\/nav>/)[0]
  assert.doesNotMatch(nav, /data-mode="saved"/)
  assert.match(html, /id="user-btn"[^>]*aria-haspopup="menu"/)
  assert.match(html, /id="user-menu"[^>]*role="menu" hidden>/)
  for (const item of ['我的收藏 <b id="num">0</b>','data-account="avatar"','data-account="wechat"',
    'data-account="nickname"','data-account="password"','role="menuitem" data-key-open>模型配置<']) {
    assert.ok(html.includes(item),'缺少菜单项 '+item)
  }
  assert.match(html, /<input type="file" id="avatar-input" accept="image\/\*" hidden>/)
  assert.match(html, /<dialog id="account-dialog"/)
  const page = buildPage()
  const { imports } = JSON.parse(page.match(/type="importmap">([^<]+)/)[1])
  assert.ok(imports['#app/core/account'])
  assert.ok(imports['#app/core/account-controller'])
  assert.match(page, /\.user-menu-head/)
  assert.match(page, /\.user-btn\.has-avatar img/)
  assert.match(page, /object-fit:cover/)
  assert.match(page, /\.user-menu-avatar \{\s*position:relative/)
  assert.match(read('src/core/account-controller.js'), /avatarFit\(size\)/)
})

test('账户资料读写容错，头像仅接受本地图片数据', () => {
  const store = new Map()
  const storage = { getItem:k => store.get(k) ?? null, setItem:(k,v) => store.set(k,v) }
  const getStorage = () => storage
  assert.deepEqual(loadAccount(getStorage),defaultAccount())
  store.set(ACCOUNT_KEY,'{bad json')
  assert.deepEqual(loadAccount(getStorage),defaultAccount())
  store.set(ACCOUNT_KEY,JSON.stringify({ nickname:'  小明  ', avatar:'javascript:alert(1)',
    wechat:{ bound:true, id:'wxid_1' }, updatedAt:'x' }))
  const loaded = loadAccount(getStorage)
  assert.equal(loaded.nickname,'小明')
  assert.equal(loaded.avatar,'')
  assert.deepEqual(loaded.wechat,{ bound:true, id:'wxid_1' })
  assert.equal(loaded.updatedAt,0)
  const avatar = 'data:image/png;base64,' + 'A'.repeat(40)
  assert.equal(persistAccount({ ...loaded, avatar },getStorage),true)
  assert.equal(loadAccount(getStorage).avatar,avatar)
  assert.equal(AVATAR_MAX_BYTES,1024 * 1024)
})

test('昵称与密码校验及哈希不可逆', async () => {
  assert.equal(sanitizeNickname('   '),null)
  assert.equal(sanitizeNickname('  小明  '),'小明')
  assert.equal(sanitizeNickname('x'.repeat(25)).length,20)
  assert.equal(validNewPassword('12345'),false)
  assert.equal(validNewPassword('123456'),true)
  assert.equal(validNewPassword('x'.repeat(65)),false)
  const account = defaultAccount()
  account.passwordSalt = 'salt-1'
  account.passwordHash = await hashPassword('secret123',account.passwordSalt)
  assert.notEqual(account.passwordHash,'secret123')
  assert.equal(await verifyPassword('secret123',account),true)
  assert.equal(await verifyPassword('wrong',account),false)
  assert.equal(await verifyPassword('anything',defaultAccount()),true)
})

test('账户设置表单按分区渲染并转义用户输入', () => {
  const account = { ...defaultAccount(), nickname:'<b>小明</b>', wechat:{ bound:false, id:'' } }
  assert.equal(accountTitle('nickname'),'修改昵称')
  assert.equal(accountTitle('password'),'修改密码')
  assert.equal(accountTitle('wechat'),'绑定微信')
  assert.equal(accountTitle('other'),'账户设置')
  const nick = renderAccountBody('nickname',account)
  assert.match(nick,/data-account-form="nickname"/)
  assert.ok(!nick.includes('<b>小明</b>'))
  assert.match(nick,/&lt;b&gt;小明&lt;\/b&gt;/)
  const pwd = renderAccountBody('password',defaultAccount())
  assert.match(pwd,/data-account-form="password"/)
  assert.doesNotMatch(pwd,/id="account-old"/)
  const bound = renderAccountBody('password',{ ...account, passwordHash:'hash' })
  assert.match(bound,/id="account-old"/)
  assert.match(renderAccountBody('wechat',defaultAccount()),/account-qr/)
  const wechat = renderAccountBody('wechat',{ ...account, wechat:{ bound:true, id:'wx_1' } })
  assert.match(wechat,/已绑定微信：wx_1/)
  assert.match(wechat,/data-account-wechat="unbind"/)
})
