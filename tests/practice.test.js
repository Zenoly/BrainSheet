import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { read } from '../scripts/data.mjs'
import { createAppServer } from '../scripts/server.mjs'
import { buildPage } from '../scripts/build.mjs'
import { advance, gradePractice, mastery } from '#app/core/practice'
import { RETEST_DELAY } from '#app/core/attempts'

const items = JSON.parse(read('data/practice.json'))
const sample = items.find(q => q.sourceId === 'QB00009')

test('考纲题库全部答案键、错因、漏选、提示档位与规范化判分', () => {
  assert.equal(items.length,598)
  assert.equal(new Set(items.map(q => q.id)).size,598)
  assert.equal(new Set(items.map(q => q.syllabusId)).size,51)
  assert.equal(items.filter(q => q.answer.mode === 'integers').length,389)
  for (const q of items) {
    assert.match(q.id,/^QB\d{5}[-a-z0-9]*$/)
    assert.equal(q.hints.length,4)
    assert.equal(q.hints[3].text,q.solution)
    for (let level=0;level<=4;level++) {
      assert.equal(gradePractice(q,q.answer.value,level).score,100-level*20)
    }
    for (const [input,text] of Object.entries(q.feedback.wrong)) {
      const result = gradePractice(q,input)
      assert(!result.right && result.message.includes(text),q.id)
    }
    if (q.type === '多选') {
      for (let mask=1;mask<2**q.options.length;mask++) {
        const input = q.options.filter((o,i) => mask >> i & 1).map(o => o.id).reverse().join('')
        const result = gradePractice(q,input)
        assert.equal(result.right,[...input].sort().join('') === q.answer.value)
        assert(!result.message.includes('undefined'))
        for (const k of q.answer.value) if (!input.includes(k)) assert(result.message.includes(q.feedback.missing[k]))
      }
    }
  }
  const multi = items.find(q => q.id === 'QB00299')
  assert(gradePractice(multi,'03628800， ２８８００').right)
  assert.throws(() => gradePractice(multi,'3628800,,28800'))
  assert.throws(() => gradePractice(multi,'-2'))
  assert(gradePractice(items.find(q=>q.sourceId==='QB00682'),'C').message.includes('结论正确'))
  assert.equal(mastery(items,{}).mean,null)
})

test('考纲练习仅服务端判题，P4 后得 20 分，跳过不覆盖首答，24 小时后到期', () => {
  assert(!buildPage({localProxy:true}).includes(sample.solution))
  assert(buildPage().includes(sample.solution))
  let record
  for (let i=0;i<4;i++) record=advance(sample,record,{revision:i,action:'hint'},0)
  assert.throws(() => advance(sample,record,{revision:4,action:'hint'},0))
  record=advance(sample,record,{revision:4,action:'submit',input:'8'},5)
  assert.equal(record.first.score,20)
  assert.equal(record.due,5+RETEST_DELAY)
  record=advance(sample,record,{revision:5,action:'retry'},10)
  record=advance(sample,record,{revision:6,action:'skip'},20)
  assert.equal(record.result.score,0)
  assert.equal(mastery(items,{[sample.id]:record}).mean,20)
})

test('正式站接口只返回已展开内容，SQLite 重启恢复，九题记录隔离，拒绝覆盖与伪造分数', async t => {
  const dir=mkdtempSync(join(tmpdir(),'brainsheet-practice-'))
  let server, base
  async function start() {
    server=createAppServer({filename:join(dir,'db'),now:()=>500})
    server.listen(0,'127.0.0.1')
    await once(server,'listening')
    base='http://127.0.0.1:'+server.address().port+'/api/'
  }
  async function stop() {
    if (!server?.listening) return
    server.close()
    await once(server,'close')
  }
  t.after(async()=>{await stop();rmSync(dir,{recursive:true,force:true})})
  await start()
  const get = async path => (await fetch(base+path)).json()
  const put = async (body,status=200) => {
    const res=await fetch(base+'practice/'+sample.id,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
    assert.equal(res.status,status)
    return res.json()
  }
  const initial=await get('practice')
  assert.equal(initial.items.length,598)
  assert.deepEqual(initial.records,{})
  for (const q of initial.items) for (const key of ['answer','hints','feedback','solution']) assert(!(key in q))
  await put({revision:0,action:'submit',input:'8',score:100},400)
  const first=await put({revision:0,action:'hint'})
  assert.deepEqual(first.hints,[sample.hints[0].text])
  assert(!first.solution)
  await put({revision:0,action:'submit',input:'8'},409)
  const wrong=await put({revision:1,action:'submit',input:'6'})
  assert.equal(wrong.first.score,0)
  assert.equal(wrong.solution,sample.solution)
  await stop()
  await start()
  assert.deepEqual((await get('practice')).records[sample.id],wrong)
  await put({revision:2,action:'retry'})
  const right=await put({revision:3,action:'submit',input:'8'})
  assert.equal(right.first.score,0)
  assert.equal(right.due,500+RETEST_DELAY)
  assert.equal(right.result.score,100)
  assert.equal((await fetch(base+'progress')).status,410)
})
