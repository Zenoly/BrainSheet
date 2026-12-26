import test from 'node:test'
import assert from 'node:assert/strict'
import { createBoard } from '#app/core/board'
import { createCatalog } from '#app/content/catalog'
import { loadSaved, persist } from '#app/core/storage'
import { loadData } from '../scripts/data.mjs'

const db = createCatalog(loadData())
const init = () => createBoard(db,new Set(),() => 0.42)

test('首屏及顺序换批覆盖全部卡片，同屏无重复', () => {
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
test('全部章节随机换批不重复，具体章节固定显示全部八张', () => {
  const board = init()
  const before = [...board.state.visible]
  board.rotate(true)
  assert.equal(board.state.visible.filter(id=>before.includes(id)).length,0)
  assert.equal(new Set(board.state.visible).size,6)
  for (const ch of db.chapters) {
    board.select('board',ch.id)
    const expected = db.topics.filter(t=>t.chapter===ch.id).map(t=>t.id)
    assert.equal(expected.length,8)
    assert.deepEqual(board.state.visible,expected)
    board.rotate(true)
    assert.deepEqual(board.state.visible,expected)
  }
})
test('收藏和辨析页不受手动换批影响', () => {
  const b = init()
  b.toggleSaved('tree')
  for (const mode of ['pairs','saved']) {
    b.select(mode)
    const before = [...b.state.visible]
    b.rotate(true)
    assert.deepEqual(b.state.visible,before)
  }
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
