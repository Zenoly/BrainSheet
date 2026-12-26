import test from 'node:test'
import assert from 'node:assert/strict'
import { createBoard } from '#app/core/board'
import { createCatalog } from '#app/content/catalog'
import { loadData } from '../scripts/data.mjs'

const db = createCatalog(loadData())

test('完整列表按章节和内容文件顺序展示，返回速览恢复展开前的队列', () => {
  const b = createBoard(db,new Set(),() => 0.42)
  b.rotate(true)
  const batch = [...b.state.visible]
  const queue = [...b.state.pool]
  b.toggleAll()
  const expected = db.topics.map(t => t.id)
  assert.equal(expected.length,32)
  assert.deepEqual(b.state.visible,expected)
  b.rotate(true)
  b.rotate()
  assert.deepEqual(b.state.visible,expected)
  b.toggleAll()
  assert.deepEqual(b.state.visible,batch)
  assert.deepEqual(b.state.pool,queue)
})

test('从速览或完整列表选章后固定按目录展示，选择全部恢复速览', () => {
  const b = createBoard(db)
  for (const ch of db.chapters) {
    for (const expanded of [false,true]) {
      if (expanded) b.toggleAll()
      b.select('board',ch.id)
      const expected = db.topics.filter(t=>t.chapter===ch.id).map(t=>t.id)
      assert.equal(b.state.showAll,true)
      assert.deepEqual(b.state.visible,expected)
      b.toggleAll()
      b.rotate()
      assert.deepEqual(b.state.visible,expected)
      b.select('board',null)
      assert.equal(b.state.showAll,false)
      assert.deepEqual(b.state.visible,db.opening)
    }
  }
})

test('二元关系进入和退出专题保留章节顺序、收藏和侧栏', () => {
  const b = createBoard(db)
  b.toggleAll()
  b.select('board','relations')
  assert.ok(b.state.showAll)
  assert.equal(b.state.visible.length,8)
  assert.ok(!b.state.visible.includes('irreflexivity'))
  const chapter = [...b.state.visible]
  b.setSummary('relation-properties')
  b.nextPair()
  const pair = b.state.pair
  b.toggleSaved('transitivity')
  b.toggleAll()
  assert.equal(b.state.visible.length,8)
  assert.equal(b.state.pair,pair)
  assert.equal(b.state.summary,'relation-properties')
  b.setSummary(null)
  assert.deepEqual(b.state.visible,chapter)
  assert.equal(b.state.pair,pair)
  assert.ok(b.state.saved.has('transitivity'))
})

test('离开知识看板后重置完整列表，收藏页和辨析页不受切换影响', () => {
  const b = createBoard(db,new Set(['tree']))
  for (const mode of ['saved','pairs']) {
    b.toggleAll()
    b.select(mode)
    const before = [...b.state.visible]
    b.toggleAll()
    assert.equal(b.state.showAll,false)
    assert.deepEqual(b.state.visible,before)
    b.select('board')
    assert.deepEqual(b.state.visible,db.opening)
  }
})
