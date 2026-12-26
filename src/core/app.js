import { createCatalog } from '#app/content/catalog'
import { loadSaved, persist } from '#app/core/storage'
import { createBoard } from '#app/core/board'
import { createProgress } from '#app/core/progress'
import { createCoach } from '#app/core/coach'
import { recommend } from '#app/core/priority'
import { paintCoach } from '#app/components/coach'
import { pendingPanel } from '#app/components/recommendations'
import { learningProfile } from '#app/components/profile'
import { answer } from '#app/ai/answer'
import { grade, getHint, createProfileBuilder } from '#app/ai/coach'
import { icon } from '#app/components/icons'
import { showDialog } from '#app/components/dialog'
import { get, render, paintNav, paintGrid, paintPair, paintSaved, paintStudy, clock, notify } from '#app/components/dashboard'

export function mount(data, services = {}) {
  const db = createCatalog(data)
  const board = createBoard(db,loadSaved(db))
  const { state } = board
  const dialog = get('detail')
  const ask = (id,q) => answer(db,id,q)

  // D 的画像未注入时，只声明训练点尚未测试，不推算任何掌握度。
  function untestedProfile() {
    const rows = []
    for (const question of db.exercises) {
      if (rows.some(row => row.topicId === question.topicId)) continue
      rows.push({ topicId:question.topicId, score:null, maxHint:0, due:null,
        initial:null, variant:null, retest:null })
    }
    return { initialComplete:false, allCorrect:false, rows }
  }

  let coachState = null
  let expanded = false
  function currentProfile() {
    return coachState?.profile ?? untestedProfile()
  }
  function paintPending() {
    const panel = get('recommend')
    const profile = currentProfile()
    get('profile').innerHTML = learningProfile(db,profile,Date.now())
    const result = coachState?.recommendations ?? recommend(profile,db.frequency,Date.now())
    const listHeight = panel.querySelector('.recommend-list')?.getBoundingClientRect().height
    panel.innerHTML = pendingPanel(db,result,profile,expanded ? db.topics.length : 3)
    panel.classList.toggle('expanded',expanded)
    if (expanded && listHeight !== undefined) {
      panel.querySelector('.recommend-list').style.height = listHeight + 'px'
    }
    const toggle = get('recommend-toggle')
    toggle.textContent = expanded ? '收起' : '查看全部 ' + db.topics.length + ' 项'
    toggle.setAttribute('aria-expanded',expanded)
  }
  get('recommend-toggle').onclick = () => {
    expanded = !expanded
    paintPending()
  }
  const paint = state => {
    coachState = state
    paintCoach(state)
    if (!get('dashboard').hidden) paintPending()
  }
  const coach = createCoach(db,createProgress(db.exercises),paint,{
    grade, getHint, buildProfile:createProfileBuilder(db.exercises), recommend, ...services
  })
  for (const el of document.querySelectorAll('[data-icon]')) {
    el.innerHTML = icon(el.dataset.icon,20)
  }

  let chapterScroll = 0
  function select(mode, chapter, pair) {
    board.select(mode,chapter,pair)
    render(db,state)
  }

  // 使用片段地址，让本机服务和单文件离线包共用浏览器历史。
  const training = get('coach')
  const entry = get('nav').querySelector('[data-coach="open"]')
  const back = get('coach-return')
  let boardScroll = 0
  history.scrollRestoration = 'manual'
  function syncPage() {
    const active = location.hash === '#training'
    if (active === !training.hidden) return
    if (active) boardScroll = window.scrollY
    get('dashboard').hidden = active
    training.hidden = !active
    document.title = active ? '能力训练 · 会了吗' : '会了吗'
    paintNav(active ? 'coach' : state.mode)
    if (active) {
      back.lastElementChild.textContent = {board:'返回看板',pairs:'返回易混辨析',saved:'返回我的收藏'}[state.mode]
      const target = history.state?.questionId
      if (target && coachState?.questions.some(q => q.id === target)) coach.dispatch('question',target)
      else coach.dispatch('open')
    } else paintPending()
    window.scrollTo(0,active ? 0 : boardScroll)
    const focus = active ? get('coach-title') : entry
    focus.focus({preventScroll:true})
  }
  function leaveCoach() {
    if (history.state?.fromBoard) history.back()
    else {
      history.replaceState(null,'',location.href.split('#')[0])
      syncPage()
    }
  }
  back.onclick = leaveCoach
  window.addEventListener('popstate',syncPage)
  window.addEventListener('hashchange',syncPage)

  document.addEventListener('click', e => {
    if (e.target === dialog) {
      const { left,right,top,bottom } = dialog.getBoundingClientRect()
      if (e.clientX < left || e.clientX > right || e.clientY < top || e.clientY > bottom) dialog.close()
      return
    }
    const button = e.target.closest('button')
    if (!button) return
    const d = button.dataset
    if (d.coach === 'open' || d.openCoach) {
      if (training.hidden) {
        history.pushState({fromBoard:true,questionId:d.value},'','#training')
        syncPage()
      }
    } else if (d.coach) {
      coach.dispatch(d.coach,d.value)
    } else if (d.mode && !training.hidden) {
      if (d.mode !== state.mode) {
        select(d.mode)
        boardScroll = 0
      }
      leaveCoach()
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
  syncPage()
  if (training.hidden) coach.dispatch('open')
  window.setInterval(clock,1000)
}
