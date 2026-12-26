// 记忆调度参考艾宾浩斯 1/3/7/15 天复习节奏，纯本地确定性计算，无外部依赖。
const MIN = 60000
const DAY = 86400000
const STEPS = [DAY, 3 * DAY, 7 * DAY, 15 * DAY]
const LEVEL_WEIGHT = { forget: 0, fuzzy: 1, know: 2, master: 3 }

function shuffle(list, rng) {
  const copy = [...list]
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}

function dayKey(at) {
  const d = new Date(at)
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') +
    '-' + String(d.getDate()).padStart(2, '0')
}

export function createRecite(db, saved = null, rng = Math.random, now = () => Date.now()) {
  const todayKey = dayKey(now())
  const savedToday = saved?.today?.date === todayKey ? saved.today : null
  const savedRound = savedToday && Number.isInteger(saved?.round?.number) && saved.round.number > 0
    ? {
        number: saved.round.number,
        done: Array.isArray(saved.round.done)
          ? [...new Set(saved.round.done.filter(id => db.ids.includes(id)))]
          : []
      }
    : { number: 0, done: [] }
  const state = {
    queue: [],
    index: 0,
    revealed: false,
    mainRevealed: false,
    reviewing: false,
    showReport: false,
    previousId: saved?.previousId && db.ids.includes(saved.previousId) ? saved.previousId : null,
    items: { ...(saved?.items || {}) },
    round: savedRound,
    today: savedToday
      ? { date: todayKey, count: savedToday.count || 0, done: [...(savedToday.done || [])] }
      : { date: todayKey, count: 0, done: [] }
  }

  function entry(id) {
    if (!state.items[id]) state.items[id] = { level: null, step: 0, due: 0, last: 0 }
    return state.items[id]
  }

  function orderByMemory(ids) {
    const base = shuffle(ids, rng)
    const rank = new Map(base.map((id, i) => [id, i]))
    return [...base].sort((a, b) => {
      const ea = entry(a)
      const eb = entry(b)
      const wa = ea.level in LEVEL_WEIGHT ? LEVEL_WEIGHT[ea.level] : 4
      const wb = eb.level in LEVEL_WEIGHT ? LEVEL_WEIGHT[eb.level] : 4
      return wa - wb || ea.step - eb.step || ea.due - eb.due || rank.get(a) - rank.get(b)
    })
  }

  function currentRoundDone() {
    return state.round.number > 0 ? state.round.done : state.today.done
  }

  function buildQueue() {
    if (state.round.number > 0) {
      const remaining = orderByMemory(db.ids.filter(id => !state.round.done.includes(id)))
      const done = shuffle(db.ids.filter(id => state.round.done.includes(id)), rng)
      state.queue = [...remaining, ...done]
    } else {
      const base = shuffle(db.ids, rng)
      const rank = new Map(base.map((id, i) => [id, i]))
      // 当天已背过的放在后面，保证中途关闭再打开仍先完成未背知识点。
      const unseen = base.filter(id => !state.today.done.includes(id))
      const done = base.filter(id => state.today.done.includes(id))
      const due = id => state.items[id]?.due || 0
      unseen.sort((a, b) => due(a) - due(b) || rank.get(a) - rank.get(b))
      state.queue = [...unseen, ...done]
    }
    state.index = 0
    state.revealed = false
    state.mainRevealed = false
  }

  function mainId() {
    return state.queue[state.index] ?? null
  }

  function currentId() {
    return state.reviewing ? state.previousId : mainId()
  }

  function reveal() {
    if (!currentId()) return
    state.revealed = true
    if (!state.reviewing) state.mainRevealed = true
  }

  function isComplete() {
    const done = currentRoundDone()
    return db.ids.every(id => done.includes(id))
  }

  function canPrev() {
    const main = mainId()
    const progress = currentRoundDone().length
    return !isComplete() && !state.reviewing && progress > 0 && !!state.previousId &&
      state.previousId !== main
  }

  function prev() {
    if (!canPrev()) return false
    state.reviewing = true
    state.revealed = true
    return true
  }

  function nextView() {
    if (!state.reviewing) return false
    state.reviewing = false
    state.revealed = state.mainRevealed
    return true
  }

  function advance(id) {
    // 本轮先过完全部知识点；忘记/模糊通过更早的 due 在下一轮排到前面，避免当天被重复评分覆盖。
    const rest = state.queue.filter(x => x !== id)
    rest.push(id)
    state.queue = rest
    state.index = 0
  }

  function applyLevel(e, level, t) {
    if (level === 'forget') {
      e.level = level
      e.step = 0
      e.due = t + MIN
    } else if (level === 'fuzzy') {
      e.level = level
      e.step = 0
      e.due = t + 3 * MIN
    } else if (level === 'know') {
      e.level = level
      e.step = Math.min(e.step + 1, STEPS.length)
      e.due = t + STEPS[e.step - 1]
    } else {
      e.level = level
      e.step = STEPS.length
      e.due = t + Math.max(15 * DAY, (e.due - t) * 2)
    }
    e.last = t
    return e
  }

  function rate(level) {
    if (isComplete()) throw new Error('今日背诵已完成')
    const id = currentId()
    if (!id || !state.revealed) throw new Error('请先查看知识点')
    if (!['forget', 'fuzzy', 'know', 'master'].includes(level)) throw new Error('未知记忆等级')
    const t = now()
    const e = applyLevel(entry(id), level, t)
    if (state.reviewing) {
      // 修改上一个知识点的记忆状态，今日计数不变，随后回到当前正在记忆的知识点。
      state.reviewing = false
      state.revealed = state.mainRevealed
      return e
    }
    const key = dayKey(t)
    if (state.today.date !== key) {
      state.today = { date: key, count: 0, done: [] }
      state.round = { number: 0, done: [] }
    }
    if (state.round.number > 0) {
      if (!state.round.done.includes(id)) state.round.done.push(id)
      if (!state.today.done.includes(id)) {
        state.today.done.push(id)
        state.today.count = state.today.done.length
      }
    } else if (!state.today.done.includes(id)) {
      state.today.done.push(id)
      state.today.count = state.today.done.length
    }
    state.previousId = id
    advance(id)
    state.mainRevealed = false
    state.revealed = false
    return e
  }

  function startExtraRound() {
    if (!isComplete()) return false
    state.round = { number: state.round.number + 1, done: [] }
    state.previousId = null
    state.reviewing = false
    state.showReport = false
    state.mainRevealed = false
    state.revealed = false
    state.queue = orderByMemory(db.ids)
    state.index = 0
    return true
  }

  function toggleReport() {
    state.showReport = !state.showReport
    return state.showReport
  }

  function closeReport() {
    if (!state.showReport) return false
    state.showReport = false
    return true
  }

  function levelCounts() {
    const counts = { master: 0, know: 0, fuzzy: 0, forget: 0 }
    for (const id of state.today.done) {
      const level = state.items[id]?.level
      if (level in counts) counts[level] += 1
    }
    return counts
  }

  function report() {
    const entries = state.today.done.map(id => {
      const item = state.items[id] || { level: null, step: 0, due: 0, last: 0 }
      return {
        id,
        title: db.byId.get(id)?.title || id,
        chapter: db.byId.get(id)?.chapter || '',
        level: item.level,
        step: item.step,
        due: item.due,
        last: item.last
      }
    })
    return { date: state.today.date, count: state.today.count, total: db.ids.length, entries }
  }

  function snapshot() {
    return {
      version: 4,
      items: state.items,
      today: { date: state.today.date, count: state.today.count, done: [...state.today.done] },
      round: { number: state.round.number, done: [...state.round.done] },
      previousId: state.previousId
    }
  }

  buildQueue()
  return {
    state, currentId, reveal, isComplete, canPrev, prev, nextView, rate,
    startExtraRound, toggleReport, closeReport, report, levelCounts, snapshot
  }
}
