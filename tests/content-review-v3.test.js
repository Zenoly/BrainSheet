import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { read } from '../scripts/data.mjs'
import { createAppServer } from '../scripts/server.mjs'
import { audit } from '../scripts/audit-style.mjs'
import { buildPage } from '../scripts/build.mjs'
import { advance, independentStats, practiceClient } from '#app/core/practice'
import { RETEST_DELAY } from '#app/core/attempts'

const load=name=>JSON.parse(read('data/'+name+'.json'))
const bank=load('practice'), refs=load('practice-reference'), all=[...bank,...refs]
const get=id=>all.find(t=>+t.id.slice(2,7)===id)
const report=load('review-v3'), release=load('review-v4')

test('独立试练 HTML 仅含 243 道练习，没有三阶段锁和其他题目数据',()=>{
  const html=buildPage({trialOnly:true})
  const embedded=id=>JSON.parse(html.split('id="'+id+'">')[1].split('</script>')[0])
  const trial=embedded('practice-data')
  assert.deepEqual(new Set(trial.map(t=>t.id)),new Set(release.trialIds))
  assert.ok(trial.every(t=>t.stage==='practice'&&!t.pathId&&!t.sameTaskIds))
  assert.equal(embedded('catalog').references.length,0)
  assert.equal(embedded('catalog').paths.length,0)
})

test('第二轮 75 题 79 处修改可追踪，243 试练和分流名单不重叠',()=>{
  const trial=bank.filter(t=>t.trial)
  assert.deepEqual(new Set(trial.map(t=>t.id)),new Set(release.trialIds))
  assert.equal(trial.length,243)
  assert.equal(trial.filter(t=>t.answer.mode==='integers').length,231)
  assert.equal(new Set(trial.map(t=>t.syllabusId)).size,43)
  assert.equal(bank.filter(t=>t.trialHold==='review').length,40)
  assert.equal(bank.filter(t=>t.trialHold==='repeat').length,10)
  assert.equal(report.revisions.length,79)
  const revised=new Set(report.revisions.map(m=>m.id))
  assert.equal(revised.size,75)
  assert.equal(refs.filter(t=>revised.has(t.id)).length,8)
  const originals=load('practice-families').filter(f=>f.kind==='相同任务')
  assert.ok(originals.every(f=>f.ids.filter(id=>release.trialIds.includes(id)).length<=1))
  assert.deepEqual(trial.filter(q=>revised.has(q.id)).map(t=>t.id.slice(0,7)),['QB00112','QB00941'])
  for (const q of trial) assert.ok(!q.trialHold)
  assert.deepEqual(trial.filter(q=>q.pendingReview).map(q=>q.id),[get(225).id])
  for (const m of report.revisions) {
    const q=all.find(t=>t.id===m.id)
    assert.equal(q.revision,'review-v3')
    assert.equal(q.reviewedId||q.previousId||q.id,m.reviewedId)
  }
  for(const k of [328,383,928]) assert.match(read('data/'+get(k).figure),/^<svg /)
  for(const k of [334,418]) assert.equal(get(k).origin,'adapted')
})

test('三道边界题锁定集合、有限图和底集，评分版本隔离',()=>{
  for(const id of [34,92,146]) assert.equal(get(id).id,get(id).previousId+'-r3')
  assert.match(get(34).stem,/均不同/)
  assert.equal(+get(34).answer.value,2**3-2)
  assert.match(get(92).stem,/有限无向图/)
  assert.match(get(92).options.find(o=>o.id===get(92).answer.value).text,/^否。/)
  const q=get(146)
  assert.match(q.stem,/A=\{1,2,3,4,5\}/)
  const edges=new Set([...q.stem.matchAll(/\((\d),(\d)\)/g)].map(m=>m[1]+m[2]))
  const points='12345'
  for(const edge of [...edges]) edges.add(edge[1]+edge[0])
  for(const v of points) edges.add(v+v)
  for(const k of points) for(const a of points) for(const b of points)
    if(edges.has(a+k)&&edges.has(k+b)) edges.add(a+b)
  assert.equal(+q.answer.value,edges.size)
})

test('判断题复测标点、长度和跨章理由模型，仅检测当前样本',()=>{
  const r=audit(bank)
  assert.equal(r.count,188)
  assert.equal(r.onlyPunctuation,0)
  for(const k of ['longest','shortest','median']) assert.ok(r[k]<=188*0.4,k)
  assert.ok(r.modelHit<138)
})

test('服务端解析暴露跨 25 小时保留，切换同任务 ID 不增加独立首答',async t=>{
  let now=0
  const app=createAppServer({filename:':memory:',now:()=>now})
  app.listen(0,'127.0.0.1')
  await once(app,'listening')
  t.after(()=>app.close())
  const url='http://127.0.0.1:'+app.address().port+'/api/practice'
  const put=async (id,action,revision,status=200)=>{
    const q=get(id)
    const r=await fetch(url+'/'+q.id,{method:'PUT',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({revision,action,input:action==='submit'?q.answer.value:undefined})})
    assert.equal(r.status,status)
    return r.json()
  }
  await put(25,'view',0,409)
  await put(425,'submit',0,409)
  const study=await put(9,'view',0)
  assert.equal(study.solutionSeenAt,0)
  assert.equal(study.due,RETEST_DELAY)
  assert.ok(!study.first && !study.firstAttempt)
  await put(9,'submit',1,409)
  await put(300,'submit',0)
  now+=25*3600000
  await put(9,'retry',1)
  const exposed=await put(9,'submit',2)
  assert.equal(exposed.firstAttempt.phase,'exposed')
  assert.equal(exposed.firstAttempt.sawSolution,true)
  assert.equal(exposed.firstAttempt.level,0)
  const same=await put(425,'submit',0)
  assert.equal(same.firstAttempt.sameTaskSeen,true)
  assert.equal(same.result.phase,'exposed')
  const {items,records}=await (await fetch(url)).json()
  assert.deepEqual(independentStats(items,records),{correct:1,count:1,rate:100})
  assert.equal(records[get(9).id].firstAttempt.submittedAt,now)
})

test('旧版浏览器存储和提示记录保留，未知历史不倒推为 P0',async t=>{
  const q=get(9),oldKey='brainsheet-practice-v1'
  const old={revision:2,first:{score:100,submittedAt:0},level:0,result:null}
  const cache=new Map([[oldKey,JSON.stringify({[q.id]:old,orphan:old})]])
  t.mock.method(Date,'now',()=>25*3600000)
  const descriptor=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:k=>cache.get(k),setItem:(k,v)=>cache.set(k,v)
  }})
  t.after(()=>{ if(descriptor) Object.defineProperty(globalThis,'localStorage',descriptor)
    else delete globalThis.localStorage })
  const client=practiceClient([q])
  await client.save(q.id,{action:'submit',input:'8',revision:2})
  const {records}=await client.load()
  assert.equal(independentStats([q],records).count,0)
  assert.deepEqual(records[q.id].first,old.first)
  assert.deepEqual(JSON.parse(cache.get(oldKey)).orphan,old)
  let r
  for(let i=0;i<4;i++) r=advance(q,r,{action:'hint',revision:i},i)
  assert.equal(r.solutionSeenAt,3)
  assert.equal(r.maxHint,4)
  r=advance(q,r,{action:'submit',input:'8',revision:4},RETEST_DELAY+4)
  assert.equal(r.firstAttempt.phase,'assisted')
  assert.equal(r.displayedLevel,4)
  r=advance(q,r,{action:'retry',revision:5},RETEST_DELAY+5)
  r=advance(q,r,{action:'submit',input:'8',revision:6},RETEST_DELAY+6)
  assert.equal(r.result.phase,'repeat')
  assert.equal(independentStats([q],{[q.id]:r}).count,0)
})
