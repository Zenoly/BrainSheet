import test from 'node:test'
import assert from 'node:assert/strict'
import { createRecite } from '#app/core/recite'
import { loadData } from '../scripts/data.mjs'
import { createCatalog } from '#app/content/catalog'
import { buildPage } from '../scripts/build.mjs'
import { details } from '#app/components/dialog'

const db = createCatalog(loadData())
const T0 = 1760000000000
const start = (saved = null, now = () => T0) => createRecite(db, saved, () => 0.42, now)

test('今日未背诵时不出现上一个，评分后立即进入下一个并计数', () => {
  const r = start()
  assert.equal(r.state.today.count, 0)
  assert.equal(r.canPrev(), false)
  assert.equal(r.prev(), false)
  assert.throws(() => r.rate('know'))
  const first = r.currentId()
  r.reveal()
  r.rate('know')
  assert.notEqual(r.currentId(), first)
  assert.equal(r.state.revealed, false)
  assert.equal(r.state.today.count, 1)
  assert.equal(r.canPrev(), true)
})

test('任意记忆等级都跳转到下一个知识点并保存今日计数', () => {
  for (const level of ['know', 'fuzzy', 'forget', 'master']) {
    const r = start()
    const first = r.currentId()
    r.reveal()
    r.rate(level)
    assert.notEqual(r.currentId(), first)
    assert.equal(r.state.revealed, false)
    assert.equal(r.state.today.count, 1)
    assert.equal(r.state.items[first].level, level)
    assert.equal(r.snapshot().today.count, 1)
  }
})

test('上一个仅单步回溯，重选等级不减少今日已背，可返回当前知识点', () => {
  const r = start()
  const first = r.currentId()
  r.reveal()
  r.rate('know')
  const second = r.currentId()
  assert.equal(r.state.today.count, 1)
  assert.equal(r.canPrev(), true)
  assert.equal(r.prev(), true)
  assert.equal(r.currentId(), first)
  assert.equal(r.state.reviewing, true)
  assert.equal(r.state.revealed, true)
  assert.equal(r.canPrev(), false)
  assert.equal(r.prev(), false)
  assert.equal(r.state.today.count, 1)
  assert.equal(r.nextView(), true)
  assert.equal(r.currentId(), second)
  assert.equal(r.state.reviewing, false)
  assert.equal(r.state.today.count, 1)
  assert.equal(r.prev(), true)
  r.rate('master')
  assert.equal(r.currentId(), second)
  assert.equal(r.state.items[first].level, 'master')
  assert.equal(r.state.today.count, 1)
  assert.equal(r.state.reviewing, false)
})

test('默认随机顺序，不提供排序切换', () => {
  const r = start()
  assert.equal(r.setOrder, undefined)
  assert.equal(r.state.order, undefined)
  assert.notDeepEqual(r.state.queue, db.ids)
})

test('忘记和模糊通过更早的 due 在下一轮靠前再现', () => {
  const [a, b, c] = db.ids
  const saved = {
    version: 3,
    items: {
      [a]: { level: 'forget', step: 0, due: T0 + 60000, last: T0 },
      [b]: { level: 'fuzzy', step: 0, due: T0 + 180000, last: T0 },
      [c]: { level: 'know', step: 1, due: T0 + 86400000, last: T0 }
    },
    today: { date: '2000-01-01', count: 0, done: [] },
    previousId: null
  }
  const nextDay = createRecite(db, saved, () => 0.42, () => T0 + 2 * 86400000)
  const q = nextDay.state.queue
  assert.ok(q.indexOf(a) < q.indexOf(b))
  assert.ok(q.indexOf(b) < q.indexOf(c))
  const forgetRate = start()
  const f = forgetRate.currentId()
  forgetRate.reveal()
  forgetRate.rate('forget')
  assert.notEqual(forgetRate.currentId(), f)
  assert.equal(forgetRate.state.items[f].due - T0, 60000)
})

test('完成时记忆等级统计保留本轮各次选择', () => {
  const r = start()
  const levels = ['know', 'fuzzy', 'forget', 'master']
  for (let i = 0; i < db.ids.length; i++) {
    r.reveal()
    r.rate(levels[i % 4])
  }
  assert.equal(r.isComplete(), true)
  assert.equal(r.state.today.count, db.ids.length)
  assert.deepEqual(r.levelCounts(), { master: 8, know: 8, fuzzy: 8, forget: 8 })
})

test('今日中途关闭再打开先继续未背知识点', () => {
  const r = start()
  const first = r.currentId()
  r.reveal()
  r.rate('know')
  const reopened = createRecite(db, r.snapshot(), () => 0.42, () => T0)
  assert.equal(reopened.isComplete(), false)
  assert.notEqual(reopened.currentId(), first)
  assert.equal(reopened.state.today.count, 1)
})

test('认识按 1/3/7/15 天间隔复习，熟知显著降低出现频率', () => {
  const DAY = 86400000
  const r = start()
  const first = r.currentId()
  r.reveal()
  r.rate('know')
  assert.equal(r.state.items[first].due - T0, DAY)
  r.prev()
  r.rate('know')
  assert.equal(r.state.items[first].due - T0, 3 * DAY)
  r.prev()
  r.rate('know')
  assert.equal(r.state.items[first].due - T0, 7 * DAY)
  r.prev()
  r.rate('master')
  assert.ok(r.state.items[first].due - T0 >= 15 * DAY)
})

test('背诵入口在导航末位、橙色突出，弹窗独立且没有多余文案', () => {
  const html = buildPage()
  const nav = html.match(/<nav[^>]*>([\s\S]*?)<\/nav>/)[1]
  const modes = [...nav.matchAll(/data-mode="([^"]+)"/g)].map(m => m[1])
  assert.deepEqual(modes, ['board', 'pairs', 'saved', 'recite'])
  assert.match(nav, /data-mode="recite" class="recite-entry"/)
  assert.match(html, /#nav \[data-mode="recite"\]/)
  assert.match(html, /<dialog id="recite-dialog"/)
  assert.doesNotMatch(html, /艾宾浩斯/)
  assert.doesNotMatch(html, /下一个知识点/)
  assert.doesNotMatch(html, /按考频/)
  assert.doesNotMatch(html, /点击白色涂抹处查看/)
})

test('今日已背问号可展开半透明菜单查看四类记忆数量', async () => {
  const { renderRecite } = await import('#app/components/recite')
  const { createBoard } = await import('#app/core/board')
  const r = start()
  assert.deepEqual(r.levelCounts(), { master: 0, know: 0, fuzzy: 0, forget: 0 })
  assert.equal(r.toggleReport(), true)
  r.reveal()
  r.rate('know')
  r.reveal()
  r.rate('fuzzy')
  r.reveal()
  r.rate('forget')
  r.reveal()
  r.rate('master')
  assert.deepEqual(r.levelCounts(), { master: 1, know: 1, fuzzy: 1, forget: 1 })
  const html = renderRecite(db, createBoard(db), r)
  assert.match(html, /data-recite-report/)
  assert.match(html, /id="recite-report"/)
  assert.match(html, /recite-help-wrap open/)
  for (const label of ['熟知', '认识', '模糊', '忘记']) {
    assert.match(html, new RegExp(label + '</span><strong>'))
  }
  assert.equal(r.toggleReport(), false)
  const closed = renderRecite(db, createBoard(db), r)
  assert.match(closed, /recite-help-wrap"/)
  assert.match(closed, /aria-expanded="false"/)
  assert.doesNotMatch(closed, /recite-help-wrap open/)
  assert.match(buildPage(), /\.recite-help-wrap:not\(\.suppressed\):hover \.recite-report/)
})

test('全部知识点背完后显示完成提示与加练按钮，今日不再安排背诵任务', async () => {
  const { renderRecite } = await import('#app/components/recite')
  const { createBoard } = await import('#app/core/board')
  const r = start()
  assert.equal(r.isComplete(), false)
  assert.equal(r.startExtraRound(), false)
  for (let i = 0; i < db.ids.length; i++) {
    r.reveal()
    r.rate('know')
  }
  assert.equal(r.isComplete(), true)
  assert.equal(r.state.today.count, db.ids.length)
  assert.equal(r.canPrev(), false)
  assert.throws(() => r.rate('know'))
  const html = renderRecite(db, createBoard(db), r)
  assert.match(html, /太棒了，你已经背完全部知识点！/)
  assert.match(html, /今日已背 32 \/ 32，明天再来复习吧。/)
  assert.match(html, /data-recite-again>我不服，再来一轮<span class="recite-again-icon"/)
  assert.doesNotMatch(html, /😏/)
  const page = buildPage()
  assert.match(page, /\.recite-again-icon/)
  assert.match(page, /background:url\('data:image\/png;base64,/)
  assert.doesNotMatch(page, /\{\{reciteTauntIcon\}\}/)
  assert.doesNotMatch(html, /data-recite-reveal/)
  assert.doesNotMatch(html, /data-rate="/)
  const reopened = createRecite(db, r.snapshot(), () => 0.42, () => T0)
  assert.equal(reopened.isComplete(), true)
  assert.match(renderRecite(db, createBoard(db), reopened), /太棒了，你已经背完全部知识点！/)
})

test('完成界面显示模糊和遗忘数量', async () => {
  const { renderRecite } = await import('#app/components/recite')
  const { createBoard } = await import('#app/core/board')
  const r = start()
  const levels = ['fuzzy', 'forget', 'know', 'master']
  for (let i = 0; i < db.ids.length; i++) {
    r.reveal()
    r.rate(levels[i % levels.length])
  }
  const html = renderRecite(db, createBoard(db), r)
  assert.match(html, /class="recite-recap"/)
  assert.match(html, /class="recap-fuzzy">模糊 <strong>8<\/strong>/)
  assert.match(html, /class="recap-forget">遗忘 <strong>8<\/strong>/)
})

test('我不服再来一轮会开启新轮次，并按记忆情况重排顺序', async () => {
  const { renderRecite } = await import('#app/components/recite')
  const { createBoard } = await import('#app/core/board')
  const r = start()
  const levels = ['know', 'fuzzy', 'forget', 'master']
  const firstRound = []
  for (let i = 0; i < db.ids.length; i++) {
    firstRound.push(r.currentId())
    r.reveal()
    r.rate(levels[i % levels.length])
  }
  assert.equal(r.isComplete(), true)
  assert.equal(r.startExtraRound(), true)
  assert.equal(r.state.round.number, 1)
  assert.deepEqual(r.state.round.done, [])
  assert.equal(r.state.today.count, db.ids.length)
  assert.equal(r.isComplete(), false)
  assert.equal(r.canPrev(), false)
  assert.equal(r.state.previousId, null)
  assert.equal(r.state.revealed, false)
  assert.equal(r.state.queue.length, db.ids.length)

  const weight = { forget: 0, fuzzy: 1, know: 2, master: 3 }
  const weights = r.state.queue.map(id => weight[r.state.items[id].level])
  assert.deepEqual(weights, [...weights].sort((a, b) => a - b))
  assert.equal(r.state.items[r.state.queue[0]].level, 'forget')
  assert.equal(r.state.items[r.state.queue.at(-1)].level, 'master')
  assert.match(renderRecite(db, createBoard(db), r), /data-recite-reveal/)

  const first = r.currentId()
  r.reveal()
  r.rate('master')
  assert.equal(r.state.round.done.length, 1)
  assert.equal(r.state.today.count, db.ids.length)
  assert.equal(r.isComplete(), false)
  const reopened = createRecite(db, r.snapshot(), () => 0.42, () => T0)
  assert.equal(reopened.state.round.number, 1)
  assert.equal(reopened.state.round.done.length, 1)
  assert.equal(reopened.isComplete(), false)
  assert.notEqual(reopened.currentId(), first)

  for (let i = 1; i < db.ids.length; i++) {
    r.reveal()
    r.rate('forget')
  }
  assert.equal(r.isComplete(), true)
  assert.equal(r.state.today.count, db.ids.length)
  assert.equal(r.startExtraRound(), true)
  assert.equal(r.state.round.number, 2)
  assert.equal(r.isComplete(), false)
})

test('展开内容与详情弹窗一致：保留 AI 解析、去掉跳转章节的配对按钮', () => {
  const t = db.byId.get('antisymmetry')
  const full = details(db, t)
  const noPair = details(db, t, false)
  assert.match(full, /data-pair="[^"]+"/)
  assert.doesNotMatch(noPair, /data-pair=/)
  assert.match(noPair, /data-ai="antisymmetry"/)
  assert.match(noPair, /AI 解析/)
})
