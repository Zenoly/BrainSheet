import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, mkdtempSync, rmSync } from 'node:fs'
import { advance, practiceState, mastery, independentStats, pendingQuestion, syllabusPlan } from '#app/core/practice'
import { createLightExplainer } from '#app/ai/light'
import { RETEST_DELAY } from '#app/core/attempts'
import { openProgress } from '../scripts/progress.mjs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const load = name => JSON.parse(readFileSync(new URL('../data/'+name+'.json',import.meta.url)))
const written = load('practice-reference')
const q = written.find(t=>t.id==='QB00332')
const rate = { action:'rate', input:'∀x∀y(x≠y → ¬L(x,y))', rating:'不熟悉', revision:0 }

test('SQLite 重开后能恢复主观题文字和自评',t=>{
  const dir = mkdtempSync(join(tmpdir(),'written-test-'))
  const file = join(dir,'test.db')
  let store = openProgress(file)
  t.after(()=>{store.close();rmSync(dir,{recursive:true,force:true})})
  const saved = store.practiceSave(q,rate,()=>100)
  store.close()
  store = openProgress(file)
  assert.deepEqual(store.practiceAll()[q.id],saved)
  assert.equal(saved.input,rate.input)
  assert.equal(saved.rating,rate.rating)
})

test('全库按原题号合并，主观题只返回题面并按题型归类',()=>{
  const paths = new Map(load('training-paths').map(p=>[p.id,p]))
  const {items} = practiceState([...load('practice'),...written],paths,{},0)
  assert.equal(items.length,666)
  assert.equal(new Set(items.map(t=>t.id)).size,666)
  const group = items.filter(t=>t.written)
  assert.equal(group.length,68)
  assert.ok(group.every(t=>!t.answer && t.stage==='practice'))
  assert.equal(group.filter(t=>t.type==='作图题').length,3)
  assert.equal(group.filter(t=>t.type==='证明题').length,6)
  assert.equal(group.find(t=>t.id===q.id).type,'简答题')
})

test('自评独立于客观分，未掌握 24 小时后进入复习，已掌握移出',()=>{
  const records = { [q.id]:advance(q,null,rate,100) }
  const {items} = practiceState([q],new Map(),records,101)
  const plan = now=>syllabusPlan([{id:q.knowledgeId}],items,records,now)[0]
  assert.equal(records[q.id].due,100+RETEST_DELAY)
  assert.equal(plan(99+RETEST_DELAY).questionId,undefined)
  assert.equal(plan(100+RETEST_DELAY).action,'到期复习')
  assert.equal(mastery(items,records).count,0)
  assert.equal(independentStats(items,records).count,0)
  assert.equal(pendingQuestion(items[0],records[q.id]),true)
  for (const patch of [{revision:0},{score:100},{action:'submit'},{rating:'通过'},{input:'a'.repeat(2001)}])
    assert.throws(()=>advance(q,records[q.id],{...rate,revision:1,...patch},200))
  records[q.id] = advance(q,records[q.id],{...rate,revision:1,rating:'已掌握'},300)
  assert.equal(records[q.id].due,null)
  assert.equal(plan(300).pending,0)
})

test('AI 批改仅提交本题文字，允许等价解，无配置可退出',async()=>{
  let payload
  const options = {
    keyStore:{list:async()=>[{provider:'openai',apiKey:'test'}]},
    adapterFactory:()=>({streamChat:async p=>{payload=p;return {content:'请再写出存在量词形式'}}})
  }
  const request = {question:q,answer:rate.input}
  const result = await createLightExplainer(options).reviewWritten(request)
  assert.match(result.text,/存在量词/)
  assert.deepEqual(payload.tools,[])
  assert.match(payload.system,/等价/)
  const content = JSON.parse(payload.messages[0].content)
  assert.equal(content.学生答案,rate.input)
  assert.equal(content.参考答案,q.answer.value)
  assert.equal(await createLightExplainer({keyStore:{list:async()=>[]}}).reviewWritten(request),null)
})
