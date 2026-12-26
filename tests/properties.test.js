import test from 'node:test'
import assert from 'node:assert/strict'
import { createCatalog, vertices } from '#app/content/catalog'
import { createBoard } from '#app/core/board'
import { loadSaved, persist } from '#app/core/storage'
import { answer } from '#app/ai/answer'
import { summaryMenu, summaryCard, exampleView } from '#app/components/properties'
import { card } from '#app/components/cards'
import { details } from '#app/components/dialog'
import { loadData } from '../scripts/data.mjs'
import { buildPage } from '../scripts/build.mjs'

const db = createCatalog(loadData())

test('二元关系按需进入综合归纳，从收藏进入后可返回原章', () => {
  const html = buildPage()
  assert.doesNotMatch(html,/data-density|id="density"|id="individual"/)
  const nav = html.match(/<nav[^>]*>([\s\S]*?)<\/nav>/)[1]
  assert.deepEqual([...nav.matchAll(/data-mode="([^"]+)"/g)].map(m=>m[1]), ['board','pairs','saved','recite'])
  const b = createBoard(db)
  assert.throws(()=>b.select('study'))
  b.select('saved')
  b.setSummary('relation-properties')
  assert.equal(b.state.summary,'relation-properties')
  assert.equal(b.state.mode,'board')
  assert.equal(b.state.chapter,'relations')
  assert.equal(b.state.pool.length,8)
  const initial = [...b.state.visible]
  assert.equal(initial.length,8)
  b.setSummary(null)
  assert.equal(b.state.summary,null)
  b.nextPair()
  const pair = b.state.pair
  b.setSummary('relation-types')
  assert.deepEqual(b.state.visible,initial)
  assert.equal(b.state.pair,pair)
  b.select('board','graphs')
  assert.equal(b.state.summary,null)
  assert.throws(()=>b.setSummary('tree'))
})

test('七个知识点的正反例符合定义，图和矩阵引用同一组有序对', () => {
  assert.equal(db.properties.size,5)
  assert.equal(db.examples.size,7)
  for (const [id,p] of db.examples) {
    const t = db.byId.get(id)
    const body = details(db,t)
    for (const content of [t.formula,t.definition,t.pitfall,t.explanation,'id="examples"','data-ai="'+id+'"']) {
      assert.ok(body.includes(content),content)
    }
    for (const kind of ['positive','negative']) {
      const {edges} = p[kind]
      const has = (a,b) => edges.some(([x,y]) => x === a && y === b)
      const holds = {
        reflexivity: vertices.every(x => has(x,x)),
        irreflexivity: vertices.every(x => !has(x,x)),
        symmetry: edges.every(([x,y]) => has(y,x)),
        antisymmetry: edges.every(([x,y]) => x === y || !has(y,x)),
        transitivity: edges.every(([x,y]) => vertices.every(z => !has(y,z) || has(x,z)))
      }
      holds.equivalence = holds.reflexivity && holds.symmetry && holds.transitivity
      holds['partial-order'] = holds.reflexivity && holds.antisymmetry && holds.transitivity
      assert.equal(holds[id],kind === 'positive', id+' '+kind)
      const html = exampleView(db,id,kind)
      assert.ok(html.includes(p[kind].reason))
      assert.equal((html.match(/<g transform=/g) ?? []).length,edges.length)
      for (const [a,b] of edges) assert.ok(html.includes(a+' 指向 '+b))
      assert.deepEqual([...html.matchAll(/<td[^>]*>(\d)<\/td>/g)].map(m => Number(m[1])),
        vertices.flatMap(a => vertices.map(b => Number(has(a,b)))))
    }
  }
})

test('章节卡和对比列用同一个考点 ID 打开详情，列顺序由专题决定', () => {
  const data = loadData()
  data.properties.items.reverse()
  data.properties.summaries[0].members.reverse()
  const catalog = createCatalog(data)
  const groups = [...catalog.summaries.values()]
  const menu = summaryMenu(groups)
  assert.equal(groups.length,2)
  assert.doesNotMatch(menu,/data-open|data-example|topic-column/)
  for (const group of groups) {
    assert.ok(menu.includes('data-summary="'+group.id+'"'))
    const html = summaryCard(catalog, group, new Set())
    assert.deepEqual([...html.matchAll(/class="topic-column" data-open="([^"]+)"/g)].map(m=>m[1]),group.members)
    for (const id of group.members) {
      const t = catalog.byId.get(id)
      assert.ok(card(catalog,t,new Set()).includes('data-open="'+id+'"'))
      assert.ok(html.includes(t.title))
    }
  }
})

test('专题可单独收藏和解析，提问范围限于成员', () => {
  const id = 'relation-properties'
  const b = createBoard(db)
  b.toggleSaved(id)
  let value
  const storage = () => ({setItem:(_,v)=>{value=v},getItem:()=>value})
  assert.ok(persist(b.state.saved,storage))
  const next = createBoard(db,loadSaved(db,storage))
  next.select('saved','relations')
  assert.deepEqual(next.state.visible,[id])
  assert.equal(answer(db,id,'概念对比').kind,'compare')
  assert.match(answer(db,id,'怎么理解').message,/自反性[\s\S]*传递性/)
  assert.match(answer(db,id,'反自反性是什么').message,/反自反性/)
  assert.equal(answer(db,id,'等价关系是什么').kind,'unknown')
  const result = answer(db,id,'R={(1,2),(2,)}')
  assert.equal(result.kind,'invalid')
  assert.equal(result.holds,undefined)
  assert.ok(!db.ids.includes(id) && !db.frequency.counts[id])
})

test('补充卡可收藏、检索和恢复，原有考频及换批范围不变', () => {
  const id = 'irreflexivity'
  const b = createBoard(db)
  b.toggleSaved(id)
  let value
  const storage = () => ({setItem:(_,v)=>{value=v},getItem:()=>value})
  assert.equal(persist(b.state.saved,storage),true)
  assert.ok(loadSaved(db,storage).has(id))
  b.select('saved','relations')
  assert.deepEqual(b.state.visible,[id])
  assert.match(answer(db,id,'反自反性是什么').message,/反自反性/)
  assert.equal(answer(db,'reflexivity','反自反性是什么').kind,'unknown')
  assert.equal(answer(db,id,'R={(1,1)}').holds,undefined)
  assert.equal(db.ids.length,32)
  assert.ok(!db.ids.includes(id) && !db.frequency.counts[id])
  assert.equal(db.heatRows('relations').length,8)
})

test('拒绝缺失、重复、越界的性质数据，判据和理由按文本渲染', () => {
  for (const mutate of [
    p=>{delete p.items},p=>{delete p.supplement},
    p=>p.items.pop(),p=>p.items.push(p.items[0]),p=>{p.supplement.id='tree'},
    p=>p.summaries[0].members.push('tree'),p=>p.summaries[1].members.push('equivalence'),
    p=>{p.summaries[0].tip=''},p=>{p.summaries[0].id='tree'},p=>p.types.pop(),
    p=>p.items[0].positive.edges.push([1,4]),p=>{p.items[0].negative.reason=''}
  ]) {
    const data = loadData()
    mutate(data.properties)
    assert.throws(()=>createCatalog(data),/知识库校验失败/)
  }
  const data = loadData()
  const item = data.properties.items.find(p=>p.id==='symmetry')
  item.matrixRule = item.positive.reason = '<tag>'
  const catalog = createCatalog(data)
  const group = catalog.summaries.get('relation-properties')
  assert.match(summaryCard(catalog, group, new Set()),/&lt;tag&gt;/)
  assert.match(exampleView(catalog,item.id),/&lt;tag&gt;/)
})

test('旧数据省略专题时仍可打开原看板', () => {
  const data = loadData()
  delete data.properties
  const catalog = createCatalog(data)
  const board = createBoard(catalog)
  assert.equal(catalog.properties.size,0)
  assert.deepEqual(board.state.visible,db.opening)
  board.select('board','relations')
  assert.equal(board.state.visible.length,8)
  assert.throws(()=>board.setSummary('relation-properties'))
})

test('知识看板只支持手动换批，切换侧栏辨析保留当前批次', () => {
  const board = createBoard(db)
  assert.ok(!('tick' in board) && !('setRotation' in board))
  assert.ok(!('seconds' in board.state) && !('left' in board.state))
  board.rotate(true)
  const batch = [...board.state.visible]
  assert.ok(batch.every(id => !db.opening.includes(id)))
  board.nextPair()
  assert.deepEqual(board.state.visible,batch)
})
