import { icon, palette } from '#app/components/icons'
import { escapeHtml as esc } from '#app/components/html'
import { badge, bookmark } from '#app/components/cards'
import { details } from '#app/components/dialog'
import { exampleView } from '#app/components/properties'

function arrow(direction) {
  const path = direction === 'left' ? 'M19 12H5m6-6-6 6 6 6' : 'M5 12h14m-6-6 6 6-6 6'
  return '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" ' +
    'stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="' + path + '"/></svg>'
}

function paintedMask() {
  return '<button type="button" class="recite-paint" data-recite-reveal aria-label="点击白色涂抹区域查看知识点">' +
    '<span class="stroke s1"></span><span class="stroke s2"></span><span class="stroke s3"></span></button>'
}

const LEVEL_NAMES = { master: '熟知', know: '认识', fuzzy: '模糊', forget: '忘记' }
const LEVEL_ORDER = ['master', 'know', 'fuzzy', 'forget']

function reportMenu(recite) {
  const counts = recite.levelCounts()
  const rows = LEVEL_ORDER.map(level =>
    '<div class="recite-report-row level-' + level + '">' +
    '<span>' + LEVEL_NAMES[level] + '</span><strong>' + counts[level] + '</strong></div>'
  ).join('')
  return '<div class="recite-report" id="recite-report" role="status" aria-label="今日记忆等级统计">' + rows + '</div>'
}

export function renderRecite(db, board, recite) {
  const { state } = recite
  const id = recite.currentId()
  const t = db.byId.get(id)
  const revealed = state.revealed
  const today = state.today.count

  const header = [
    '<div class="recite-head">',
    '<div class="title"><span class="recite-mark"></span><h2>知识点背诵</h2><small>今日已背 ' + today + '</small>' +
    '<span class="recite-help-wrap' + (state.showReport ? ' open' : '') + '">' +
    '<button type="button" class="recite-help" data-recite-report aria-controls="recite-report" ' +
    'aria-expanded="' + !!state.showReport + '" aria-label="查看今日记忆等级统计" title="查看今日记忆等级统计">?</button>' +
    reportMenu(recite) + '</span></div>',
    '<button class="icon" data-recite-close aria-label="关闭背诵" title="关闭">' + icon('close', 22) + '</button>',
    '</div>'
  ].join('')

  if (recite.isComplete()) {
    const counts = recite.levelCounts()
    return header + '<div class="recite-complete" role="status">' +
      '<div class="complete-mark">✓</div>' +
      '<h3>太棒了，你已经背完全部知识点！</h3>' +
      '<p>今日已背 ' + today + ' / ' + db.ids.length + '，明天再来复习吧。</p>' +
      '<div class="recite-recap" aria-label="模糊和遗忘数量">' +
      '<span class="recap-fuzzy">模糊 <strong>' + counts.fuzzy + '</strong></span>' +
      '<span class="recap-forget">遗忘 <strong>' + counts.forget + '</strong></span>' +
      '</div>' +
      '<button type="button" class="recite-again" data-recite-again>我不服，再来一轮' +
      '<span class="recite-again-icon" role="img" aria-label="挑衅表情"></span></button>' +
      '</div>'
  }

  return [header,

    '<div class="recite-stage">',
    recite.canPrev() ? '<button class="recite-arrow recite-prev" data-recite-prev aria-label="上一个知识点" title="上一个">' +
      arrow('left') + '</button>' : '',
    '<article class="tile recite-card ' + (revealed ? 'is-open' : 'is-painted') +
      '" style="--accent:' + palette[t.chapter].color + '">',
    '<div class="top">' + badge(db, t.chapter) + bookmark(t, board.state.saved) + '</div>',
    '<h3>' + esc(t.title) + '</h3>',
    '<div class="recite-body">',
    '<div class="recite-detail">' + details(db, t, false) + '</div>',
    revealed ? '' : paintedMask(),
    '</div>',
    '</article>',
    state.reviewing ? '<button class="recite-arrow recite-next-view" data-recite-next-view aria-label="回到当前知识点" title="回到当前">' +
      arrow('right') + '</button>' : '',
    '</div>',

    revealed ? '<div class="recite-actions">' +
      '<div class="recite-know-wrap">' +
      '<button class="rate rate-master" data-rate="master" hidden>熟知</button>' +
      '<button class="rate rate-know" data-rate="know" data-recite-know>认识</button>' +
      '</div>' +
      '<button class="rate rate-fuzzy" data-rate="fuzzy">模糊</button>' +
      '<button class="rate rate-forget" data-rate="forget">忘记</button>' +
      '</div>' : ''
  ].join('')
}

export function bindReciteDetails(root, db, id) {
  const box = root.querySelector('.recite-detail #examples')
  if (!box) return
  let example = 'positive'
  let figure = 'both'
  const paint = () => { box.innerHTML = exampleView(db, id, example, figure) }
  paint()
  box.addEventListener('click', e => {
    const btn = e.target.closest('button[data-example],button[data-figure]')
    if (!btn) return
    if (btn.dataset.example) example = btn.dataset.example
    if (btn.dataset.figure) figure = btn.dataset.figure
    paint()
    const selector = btn.dataset.example ? '[data-example]' : '[data-figure]'
    box.querySelector(selector + '[aria-pressed="true"]')?.focus({ preventScroll: true })
  })
}

const HOLD = 420

export function bindReciteGestures(root, onRate) {
  const know = root.querySelector('[data-recite-know]')
  if (root._reciteAbort) root._reciteAbort.abort()
  const ac = new AbortController()
  root._reciteAbort = ac
  const opt = { signal: ac.signal }
  if (!know) return
  const wrap = know.closest('.recite-know-wrap')
  const master = wrap?.querySelector('[data-rate="master"]')
  let timer = null
  let armed = false
  let start = null

  const cancel = () => {
    clearTimeout(timer)
    timer = null
    armed = false
    start = null
    if (master) {
      master.hidden = true
      master.classList.remove('over')
    }
    know.classList.remove('holding')
  }

  const inside = (el, point) => {
    if (!el || !point) return false
    const rect = el.getBoundingClientRect()
    return point.x >= rect.left - 8 && point.x <= rect.right + 8 &&
      point.y >= rect.top - 8 && point.y <= rect.bottom + 8
  }

  know.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    cancel()
    start = { x: e.clientX, y: e.clientY }
    timer = setTimeout(() => {
      armed = true
      know.classList.add('holding')
      if (master) master.hidden = false
    }, HOLD)
  }, opt)

  window.addEventListener('pointermove', e => {
    if (!start) return
    if (!armed && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 14) {
      cancel()
      return
    }
    if (armed && master) {
      master.classList.toggle('over', inside(master, { x: e.clientX, y: e.clientY }))
    }
  }, opt)

  window.addEventListener('pointerup', e => {
    if (!start) return
    const wasArmed = armed
    const onMaster = inside(master, { x: e.clientX, y: e.clientY })
    cancel()
    if (wasArmed) {
      // 吞掉长按后浏览器合成的 click，避免误记等级。
      root.dataset.rateLock = String(Date.now() + 600)
      if (onMaster) onRate('master')
    }
  }, opt)

  window.addEventListener('pointercancel', cancel, opt)
  know.addEventListener('contextmenu', e => e.preventDefault(), opt)
}
