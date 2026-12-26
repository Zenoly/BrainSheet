import { createCatalog } from '#app/content/catalog'
import { loadSaved, persist } from '#app/core/storage'
import { createBoard } from '#app/core/board'
import { createProgress } from '#app/core/progress'
import { createCoach } from '#app/core/coach'
import { paintCoach } from '#app/components/coach'
import { answer } from '#app/ai/answer'
import { icon } from '#app/components/icons'
import { showDialog } from '#app/components/dialog'
import { get, render, paintGrid, paintPair, paintSaved, paintStudy, clock, notify } from '#app/components/dashboard'

export function mount(data, services = {}) {
  const db = createCatalog(data)
  const board = createBoard(db,loadSaved(db))
  const { state } = board
  const dialog = get('detail')
  const coach = createCoach(db,createProgress(db.exercises),paintCoach,services)
  const ask = (id,q) => answer(db,id,q)
  for (const el of document.querySelectorAll('[data-icon]')) {
    el.innerHTML = icon(el.dataset.icon,20)
  }

  let chapterScroll = 0
  function select(mode, chapter, pair) {
    board.select(mode,chapter,pair)
    render(db,state)
  }

  document.addEventListener('click', e => {
    if (e.target === dialog) {
      const { left,right,top,bottom } = dialog.getBoundingClientRect()
      if (e.clientX < left || e.clientX > right || e.clientY < top || e.clientY > bottom) dialog.close()
      return
    }
    const button = e.target.closest('button')
    if (!button) return
    const d = button.dataset
    if (d.coach) {
      if (d.coach === 'open') get('coach').showModal()
      coach.dispatch(d.coach,d.value)
    } else if (d.save) {
      board.toggleSaved(d.save)
      if (!persist(state.saved)) notify('收藏仅保留至本次关闭')
      paintSaved(db,state,d.save)
      if (state.mode === 'saved') render(db,state)
    } else if (d.open || d.ai) {
      showDialog(db, state.saved, { id: d.open || d.ai, year:d.year, ai:!!d.ai }, ask)
    } else if (d.summary) {
      const fromSaved = state.mode === 'saved'
      chapterScroll = fromSaved ? 0 : window.scrollY
      board.setSummary(d.summary)
      if (fromSaved) render(db,state)
      else paintStudy(db,state)
      window.scrollTo(0,0)
      get('back-to-chapter').focus({preventScroll:true})
    } else if ('back' in d) {
      const id = state.summary
      board.setSummary(null)
      paintStudy(db,state)
      window.scrollTo(0,chapterScroll)
      get('study').querySelector('[data-summary="'+id+'"]').focus({preventScroll:true})
    } else if (d.mode) select(d.mode)
    else if ('ch' in d) select(state.mode,d.ch || null)
    else if (d.pair) {
      dialog.close()
      select('pairs',db.links.get(d.pair).chapter,d.pair)
      window.scrollTo(0,0)
    }
  })

  get('all-topics').onclick = () => { board.toggleAll(); paintGrid(db,state) }
  get('shuffle').onclick = () => { board.rotate(true); paintGrid(db,state) }
  get('cycle').onclick = () => { board.nextPair(); paintPair(db,state) }
  get('full').onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    } catch {
      notify('当前窗口不支持全屏，请用浏览器的全屏菜单')
    }
  }
  render(db,state)
  window.setInterval(clock,1000)
}
