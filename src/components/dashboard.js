import { icon, palette } from '#app/components/icons'
import { escapeHtml as esc } from '#app/components/html'
import { badge, card, compare } from '#app/components/cards'
import { heatmap } from '#app/components/heat'
import { summaryCard, summaryMenu, savedSummary } from '#app/components/properties'

export const get = id => document.getElementById(id)
const labels = { board:'知识速览', pairs:'易混辨析', saved:'我的收藏' }

export function paintStudy(db, state) {
  const groups = state.mode === 'board'
    ? [...db.summaries.values()].filter(g => g.chapter === state.chapter) : []
  const section = get('study')
  const comparing = !!state.summary
  get('toolbar').hidden = get('filters').hidden = get('grid').hidden = comparing
  get('chapter-tools').hidden = comparing || !groups.length
  section.hidden = !groups.length
  section.classList.toggle('comparing', comparing)
  section.innerHTML = comparing ? summaryCard(db,db.summaries.get(state.summary),state.saved)
    : groups.length ? summaryMenu(groups) : ''
}

export function paintGrid(db, state) {
  const grid = get('grid')
  const toggle = get('all-topics')
  get('title').textContent = state.showAll
    ? (state.chapter ? db.groups.get(state.chapter).name : '全部知识点')
    : labels[state.mode]
  toggle.setAttribute('aria-expanded',state.showAll)
  toggle.innerHTML = state.showAll ? icon('back')+'返回速览' : icon('list')+'查看全部知识点'
  get('shuffle').hidden = state.showAll
  grid.classList.toggle('all-topics',state.showAll)
  if (state.mode === 'pairs') {
    grid.innerHTML = db.pairsFor(state.chapter).map(p => compare(db,p,true)).join('')
    return
  }
  let chapter
  grid.innerHTML = state.visible.map(id => {
    if (db.summaries.has(id)) return savedSummary(db.summaries.get(id),state.saved)
    const topic = db.byId.get(id)
    let heading = ''
    if (state.showAll && !state.chapter && chapter !== topic.chapter) {
      chapter = topic.chapter
      heading = '<h2 class="chapter-heading" style="--accent:'+palette[chapter].color+'">' +
        badge(db,chapter) + '</h2>'
    }
    return heading + card(db,topic,state.saved)
  }).join('') || '<div class="empty">这里还没有收藏的卡片。<button data-mode="board">浏览知识看板</button></div>'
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
    button.title = (active ? '取消收藏' : '收藏') + db.entries.get(id).title
    button.setAttribute('aria-label',button.title)
    button.innerHTML = icon('save',20,active)
  }
}

export function clock() {
  get('time').textContent = new Date().toTimeString().slice(0,8)
}

export function paintNav(mode) {
  for (const b of document.querySelectorAll('#nav button')) {
    const active = mode === 'coach' ? b.dataset.coach === 'open' : b.dataset.mode === mode
    b.classList.toggle('on',active)
    b.setAttribute('aria-pressed',active)
  }
  const saved = document.querySelector('#user-menu [data-mode="saved"]')
  if (saved) {
    const active = mode === 'saved'
    saved.classList.toggle('on',active)
    saved.setAttribute('aria-current',active ? 'page' : 'false')
  }
}

export function render(db, state) {
  get('num').textContent = state.saved.size
  paintNav(state.mode)
  const basic = db.basicChapters ?? db.chapters
  const chapters = state.mode==='pairs' ? basic : state.mode==='saved' && db.basicChapters
    ? [...db.chapters,...basic].filter(ch=>[...state.saved].some(id=>db.entries.get(id)?.chapter===ch.id))
    : db.chapters
  const filters = [{ id:null, name:'全部' }, ...chapters]
  get('filters').innerHTML = filters.map(ch => {
    const active = ch.id === state.chapter
    return '<button aria-pressed="' + active + '" class="' + (active ? 'active' : '') +
      '" data-ch="' + (ch.id ?? '') + '">' + esc(ch.name) + '</button>'
  }).join('')
  get('count').textContent = '共 ' + (state.mode === 'pairs'
    ? db.pairsFor(state.chapter).length + ' 组' : state.pool.length + (state.mode === 'saved' ? ' 项' : ' 个考点'))
  get('control').hidden = state.mode !== 'board' || state.chapter !== null
  get('heat').innerHTML = heatmap(db,basic.some(ch=>ch.id===state.chapter)?state.chapter:null)
  paintStudy(db,state)
  paintGrid(db,state)
  paintPair(db,state)
  clock()
}

let timeout
export function notify(text) {
  clearTimeout(timeout)
  get('toast').textContent = text
  get('toast').hidden = false
  timeout = setTimeout(() => { get('toast').hidden = true },2100)
}
