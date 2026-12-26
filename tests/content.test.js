import test from 'node:test'
import assert from 'node:assert/strict'
import { createCatalog } from '#app/content/catalog'
import { loadData } from '../scripts/data.mjs'
import { buildPage } from '../scripts/build.mjs'
import { card, compare } from '#app/components/cards'
import { heatmap } from '#app/components/heat'
import { draw } from '#app/components/diagrams'
import { mount } from '#app/core/app'

const db = createCatalog(loadData())
test('基线为四章、32 张卡片、8 组辨析', () => {
  assert.equal(db.chapters.length,4)
  assert.equal(db.topics.length,32)
  assert.equal(db.pairs.length,8)
  for (const ch of db.chapters) {
    assert.equal(db.heatRows(ch.id).length,8)
    assert.equal(db.pairsFor(ch.id).length,2)
  }
})
test('五年模拟排名、热力格和零值可见', () => {
  assert.equal(db.heatRows(null)[0].id,'transitivity')
  assert.equal(db.heatRows(null).length,8)
  assert.match(heatmap(db,null),/反对称性 · 2023 年模拟 3 题/)
  assert.match(heatmap(db,'logic'),/模拟 0 题/)
})
test('数据乱序后图示、首屏及配对不依赖行号', () => {
  const data = loadData()
  data.topics.reverse()
  data.pairs.reverse()
  const other = createCatalog(data)
  for (const t of db.topics) {
    assert.equal(card(db,t,new Set()), card(other,other.byId.get(t.id),new Set()))
    if (t.diagram !== 'formula') assert.match(draw(t),/role="img"/)
  }
  for (const p of db.pairs) assert.equal(compare(db,p),compare(other,other.links.get(p.id)))
  assert.deepEqual(other.ids.slice(0,6),db.opening)
  assert.equal(heatmap(db,null),heatmap(other,null))
})
test('拒绝重复 ID、断链、缺失年份、错误题数和未核验的正式标签', () => {
  for (const mutate of [
    d=>d.topics.push(d.topics[0]),d=>{d.pairs[0].left='absent'},
    d=>d.frequency.years.pop(), d=>{d.frequency.counts.tree[0]=-1},
    d=>{d.frequency.isMock=false}, d=>{d.topics[0].definition=''}
  ]) {
    const data=loadData()
    mutate(data)
    assert.throws(()=>createCatalog(data),/知识库校验失败/)
  }
})
test('卡片文字和 SVG 标签中的特殊字符按文本显示', () => {
  const t = {...db.topics[0],title:'A < B',formula:'<tag>',definition:'a & b'}
  const page = card(db,t,new Set())
  assert.match(page,/A &lt; B/)
  assert.match(page,/a &amp; b/)
  assert.doesNotMatch(page,/<tag>/)
})
test('离线页可重复构建，包含所有入口且不加载网络脚本', () => {
  assert.equal(typeof mount,'function')
  const html = buildPage()
  assert.equal(buildPage(),html)
  assert.doesNotMatch(html,/<script[^>]+src=|<link[^>]+stylesheet|<!-- MODULES -->|data-status="passed"/)
  const {imports} = JSON.parse(html.match(/type="importmap">([^<]+)/)[1])
  assert.ok(imports['#app/core/app'])
  for (const [key,url] of Object.entries(imports)) {
    assert.ok(url.startsWith('data:text/javascript;base64,'))
    const source = Buffer.from(url.split(',')[1],'base64').toString()
    for (const [,spec] of source.matchAll(/\bfrom ['"]([^'"]+)['"]/g)) {
      assert.ok(imports[spec],key+' 引用未知模块 '+spec)
    }
  }
})
