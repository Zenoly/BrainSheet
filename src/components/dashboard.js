import { icon, icons } from '#app/components/icons'
import { escapeHtml as esc } from '#app/components/html'
import { card, compare } from '#app/components/cards'
import { heatmap } from '#app/components/heat'

export const get = id => document.getElementById(id)
const labels = { board:'知识速览', pairs:'易混辨析', saved:'我的收藏' }

export function paintGrid(db, state) {
  get('grid').innerHTML = state.mode === 'pairs'
    ? db.pairsFor(state.chapter).map(p => compare(db, p, true)).join('')
    : state.visible.map(id => card(db, db.byId.get(id), state.saved)).join('') ||
      '<div class="empty">这里还没有收藏的卡片。<button data-mode="board">浏览知识看板</button></div>'
}

export function paintPair(db, state) {
  get('compare').innerHTML = compare(db,db.links.get(state.pair))
}

export function paintSaved(db, state, id) {
  const active = state.saved.has(id)
  get('num').textContent = state.saved.size
  for (const button of document.querySelectorAll('[data-save="' + id + '"]')) {
    button.classList.toggle('yes',active)
    button.setAttribute('aria-pressed',active)
    button.title = (active ? '取消收藏' : '收藏') + db.byId.get(id).title
    button.setAttribute('aria-label',button.title)
    button.innerHTML = icon('save',20,active)
  }
}

export function clock(state) {
  get('time').textContent = new Date().toTimeString().slice(0,8)
  const button = get('play')
  button.title = state.playing ? '暂停自动轮换' : '继续自动轮换'
  button.setAttribute('aria-label',button.title)
  const percent = state.left * 100 / state.seconds
  button.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">' +
    '<circle cx="12" cy="12" r="10" opacity=".2"/><circle cx="12" cy="12" r="10" pathLength="100" stroke-dasharray="' +
    percent + ' 100" transform="rotate(-90 12 12)"/><path d="' +
    icons[state.playing ? 'pause' : 'play'] + '"/></svg>' + (state.playing ? state.left+'s' : '已暂停')
}

export function render(db, state) {
  get('num').textContent = state.saved.size
  for (const b of document.querySelectorAll('nav button')) {
    const active = b.dataset.mode === state.mode
    b.classList.toggle('on',active)
    b.setAttribute('aria-pressed',active)
  }
  get('title').textContent = labels[state.mode]
  const filters = [{ id:null, name:'全部' }, ...db.chapters]
  get('filters').innerHTML = filters.map(ch => {
    const active = ch.id === state.chapter
    return '<button aria-pressed="' + active + '" class="' + (active ? 'active' : '') +
      '" data-ch="' + (ch.id ?? '') + '">' + esc(ch.name) + '</button>'
  }).join('')
  get('count').textContent = '共 ' + (state.mode === 'pairs'
    ? db.pairsFor(state.chapter).length + ' 组' : state.pool.length + ' 个考点')
  get('control').hidden = state.mode !== 'board'
  get('interval').value = String(state.seconds)
  get('heat').innerHTML = heatmap(db,state.chapter)
  paintGrid(db,state)
  paintPair(db,state)
  clock(state)
}

let timeout
export function notify(text) {
  clearTimeout(timeout)
  get('toast').textContent = text
  get('toast').hidden = false
  timeout = setTimeout(() => { get('toast').hidden = true },2100)
}
