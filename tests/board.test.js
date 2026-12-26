import test from 'node:test'
import assert from 'node:assert/strict'
import { createBoard, intervals } from '#app/core/board'
import { createCatalog } from '#app/content/catalog'
import { loadSaved, persist } from '#app/core/storage'
import { loadData } from '../scripts/data.mjs'

const db = createCatalog(loadData())
const init = () => createBoard(db,new Set(),() => 0.42)

test('首屏及自动轮换覆盖全部卡片，同屏无重复', () => {
  const board = init()
  assert.deepEqual(board.state.visible,db.opening)
  const seen = new Set()
  for (let i=0; i<6; i++) {
    assert.equal(new Set(board.state.visible).size,6)
    board.state.visible.forEach(id => seen.add(id))
    board.rotate()
  }
  assert.equal(seen.size,32)
})
test('随机优先补充未出现卡片，单章保留四张', () => {
  const board = init()
  for (const ch of [null,...db.chapters.map(c=>c.id)]) {
    board.select('board',ch)
    const before = board.state.visible
    board.rotate(true)
    assert.equal(board.state.visible.filter(id=>before.includes(id)).length,ch ? 4 : 0)
    assert.equal(new Set(board.state.visible).size,6)
  }
})
test('暂停、弹窗、后台、收藏和辨析均不消耗倒计时', () => {
  const b = init()
  b.tick(true)
  b.pauseOrResume()
  b.tick()
  assert.equal(b.state.left,30)
  b.pauseOrResume()
  for (const mode of ['pairs','saved']) {
    b.select(mode)
    assert.equal(b.tick(),false)
    assert.equal(b.state.left,30)
  }
})
test('五个间隔到期后只换一次并复位', () => {
  const b = init()
  for (const n of intervals) {
    b.setIntervalSeconds(n)
    for (let i=1;i<n;i++) assert.equal(b.tick(),false)
    assert.equal(b.tick(),true)
    assert.equal(b.state.left,n)
  }
  assert.throws(()=>b.setIntervalSeconds(0))
})
test('章节辨析不越界，切回总览清除章节', () => {
  const b = init()
  b.select('pairs','graphs')
  const before = b.state.pair
  b.nextPair()
  assert.notEqual(b.state.pair,before)
  b.nextPair()
  assert.equal(b.state.pair,before)
  b.select('board')
  assert.equal(b.state.chapter,null)
  assert.throws(()=>b.select('pairs','graphs','quantifiers'))
})
test('旧编号迁移、去重、撤销最后一个收藏，不重复导入', () => {
  const records = new Map([['radar-v1','[17,17,900]']])
  const store = () => ({ getItem:key=>records.get(key)??null, setItem:(key,v)=>records.set(key,v) })
  const saved = loadSaved(db,store)
  const b = createBoard(db,saved)
  b.select('saved','relations')
  assert.deepEqual(b.state.visible,['antisymmetry'])
  b.toggleSaved('antisymmetry')
  assert.deepEqual(b.state.visible,[])
  assert.equal(persist(saved,store),true)
  assert.equal(loadSaved(db,store).size,0)
  assert.equal(records.get('radar-v1'),'[17,17,900]')
})
test('损坏或不可用的本地存储可降级', () => {
  const deny = () => {throw new Error('不可用')}
  assert.equal(loadSaved(db,deny).size,0)
  assert.equal(loadSaved(db,()=>({getItem:()=>'{'})).size,0)
  assert.equal(persist(new Set(),deny),false)
})

test('品牌变更保留旧版 V2 收藏，新版清空后不重复导入', () => {
  const records = new Map([['radar-v2','["tree","injection"]'],['radar-v1','[17]']])
  const store = () => ({getItem: k => records.get(k) ?? null, setItem: (k,v) => records.set(k,v)})
  assert.deepEqual([...loadSaved(db,store)], ['tree','injection'])
  assert.equal(persist(new Set(),store),true)
  assert.equal(records.get('brainsheet-v2'),'[]')
  assert.equal(records.get('radar-v2'),'["tree","injection"]')
  assert.equal(loadSaved(db,store).size,0)
})
