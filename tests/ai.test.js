import test from 'node:test'
import assert from 'node:assert/strict'
import { loadData } from '../scripts/data.mjs'
import { createCatalog } from '#app/content/catalog'
import { answer } from '#app/ai/answer'
const db = createCatalog(loadData())
const ask=(id,q)=>answer(db,id,q)
test('所有卡片按提问意图检索四种内容', () => {
  for (const topic of db.topics) {
    for (const [q,kind] of [['举个例子','example'],['哪里容易错','pitfall'],['怎么理解','method'],['定义是什么','definition']]) {
      const result = ask(topic.id,q)
      assert.equal(result.kind,kind)
      assert.ok(result.message.includes(topic.title))
    }
  }
})
test('全部辨析双向可用，长短重合词正常匹配', () => {
  for (const p of db.pairs) {
    for (const id of [p.left,p.right]) assert.ok(ask(id,'概念对比').message.includes(p.tip))
  }
  assert.match(ask('antisymmetry','和对称性有什么区别？').message,/恒等关系/)
})
test('同一关系可对称而非反对称，缺失传递边可定位', () => {
  const q='R={(1,2),(2,1)}'
  assert.equal(ask('symmetry',q).holds,true)
  assert.equal(ask('antisymmetry',q).holds,false)
  assert.equal(ask('antisymmetry','R={(1,1),(1,2)}').holds,true)
  assert.match(ask('transitivity','R={(1,2),(2,3)}').message,/缺少 \(1,3\)/)
  assert.equal(ask('transitivity','{（1，2），（2，3），（1，3）}').holds,true)
})
test('格式残缺、空白或超长输入无真假判定', () => {
  for(const s of ['','  ','R={(1,2),(2,)}','R={}','R={(1 2,3)}','a'.repeat(101)]) {
    const a=ask('antisymmetry',s)
    assert.equal(a.kind,'invalid')
    assert.equal(a.holds,undefined)
  }
})
test('拒绝预测和其他考点问题', () => {
  for(const q of ['明年考几次','天气怎么样','什么是等价关系']) assert.equal(ask('intersection',q).kind,'unknown')
})
