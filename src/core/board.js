const SIZE = 6
export const intervals = [10, 30, 60, 300, 900]

function shuffle(list, rng) {
  const copy = [...list]
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}

// 所有状态改变均经此模块。视图不直接写队列、收藏或倒计时。
export function createBoard(db, saved = new Set(), rng = Math.random) {
  const state = {
    mode: 'board', chapter: null, pair: db.defaultPair, saved,
    seconds: 30, left: 30, playing: true, pool: [], visible: []
  }

  function resetList() {
    const ids = state.mode === 'saved' ? [...state.saved] : db.ids
    state.pool = ids.filter(id => !state.chapter || db.byId.get(id).chapter === state.chapter)
    state.visible = state.mode === 'saved' ? [...state.pool] : state.pool.slice(0, SIZE)
    state.left = state.seconds
  }

  function select(mode, chapter = null, pair = null) {
    if (!['board','pairs','saved'].includes(mode) || (chapter && !db.groups.has(chapter))) {
      throw new Error('未知视图或章节')
    }
    const choices = db.pairsFor(chapter)
    if (pair && !choices.some(p => p.id === pair)) throw new Error('辨析与章节不匹配')
    state.mode = mode
    state.chapter = chapter
    state.pair = pair ?? (chapter ? choices[0].id : db.defaultPair)
    resetList()
  }

  function nextPair() {
    const list = db.pairsFor(state.chapter)
    const i = list.findIndex(p => p.id === state.pair)
    state.pair = list[(i + 1) % list.length].id
  }

  function rotate(random = false) {
    if (state.mode !== 'board') return
    const rest = state.pool.slice(state.visible.length)
    state.pool = random
      ? [...shuffle(rest, rng), ...shuffle(state.visible, rng)]
      : [...rest, ...state.visible]
    state.visible = state.pool.slice(0, SIZE)
    state.left = state.seconds
  }

  function tick(blocked = false) {
    if (blocked || !state.playing || state.mode !== 'board') return false
    if (--state.left > 0) return false
    rotate()
    return true
  }

  function setIntervalSeconds(seconds) {
    if (!intervals.includes(seconds)) throw new RangeError('不支持该轮换间隔')
    state.seconds = state.left = seconds
    state.playing = true
  }

  function toggleSaved(id) {
    if (!db.byId.has(id)) throw new Error('未知考点')
    if (saved.has(id)) saved.delete(id)
    else saved.add(id)
    if (state.mode === 'saved') resetList()
  }

  resetList()
  return { state, select, nextPair, rotate, tick, toggleSaved, setIntervalSeconds,
    pauseOrResume() { state.playing = !state.playing } }
}
