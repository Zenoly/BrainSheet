import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createAppServer } from '../scripts/server.mjs'
import { read } from '../scripts/data.mjs'
import { advance, gradePractice, independentStats, practiceState, progressView, questionView, syllabusPlan, pendingQuestion } from '#app/core/practice'
import { startReason, gradeReason, reasonView } from '#app/core/reasoning'
import { RETEST_DELAY as day } from '#app/core/attempts'
import { stageInfo } from '#app/content/training'
import { buildPaper } from '#app/content/paper'

const load=name=>JSON.parse(read('data/'+name+'.json'))
const bank=load('practice'), paths=new Map(load('training-paths').map(p=>[p.id,p]))
const get=n=>bank.find(q=>Number(q.id.slice(2,7))===n)
const verdict=q=>q.options.find(o=>o.id===q.answer.value).text[0]
const info=(q,records,now)=>stageInfo(q,paths.get(q.pathId),records,now)
function act(q,records,now,action,input) {
  const old=records[q.id]
  return records[q.id]=advance(q,old,{revision:old?.revision||0,action,input},now,info(q,records,now))
}
function submit(q,records,now,key=q.answer.value) {
  if (records[q.id]?.result) act(q,records,now,'retry')
  if (q.type==='判断推理') {
    const r=act(q,records,now,'reason',{verdict:verdict(q),text:'逐项检查条件'})
    key='ABC'[r.order.indexOf(key)]
  }
  return act(q,records,now,'submit',key)
}

test('首页 72 卡按主考点汇总，待训练与筛选一致，到期优先，未开放题只计数',()=>{
  const cards=load('knowledge/syllabus'), records={}
  const plan=now=>syllabusPlan(cards,practiceState(bank,paths,records,now).items,records,now)
  const empty=plan(0)
  assert.equal(empty.length,72)
  assert.equal(empty.filter(entry=>entry.pending===0).length,21)
  assert.equal(empty.reduce((sum,e)=>sum+e.total,0),598)
  for (const {card,total,pending,questionId} of empty) {
    assert.equal(total,bank.filter(q=>q.syllabusId===card.code).length)
    assert.equal(pending,total)
    if (questionId) {
      const q=bank.find(x=>x.id===questionId)
      assert.equal(q.knowledgeId,card.id)
      assert.equal(info(q,records,0).locked,false)
    }
  }
  submit(get(130),records,1,'800')
  submit(get(130),records,2)
  submit(get(299),records,3)
  const due=plan(day+2)
  assert.equal(due[0].questionId,get(130).id)
  assert.equal(due[0].priority,'高')
  assert.equal(due[0].action,'到期复习')
  assert.equal(due.reduce((sum,e)=>sum+e.pending,0),597)
  for (const entry of due) assert.equal(entry.pending,bank.filter(q=>
    q.knowledgeId===entry.card.id && pendingQuestion(q,records[q.id])).length)
})

test('489 道自由练习首错后订正和连续重做仍预约，满 24 小时无提示答对再清除',()=>{
  const pool=bank.filter(q=>q.stage==='practice'&&!q.repeatOf)
  assert.equal(pool.length,489)
  for (const q of pool) {
    const records={}
    const wrong=submit(q,records,1,Object.keys(q.feedback.wrong)[0])
    assert.equal(wrong.result.right,false,q.id)
    assert.equal(wrong.due,day+1,q.id)
    const fix=submit(q,records,2)
    assert.equal(fix.result.phase,'repair',q.id)
    assert.equal(fix.due,day+2,q.id)
    const again=submit(q,records,3)
    assert.equal(again.result.phase,'repeat',q.id)
    assert.equal(again.due,day+3,q.id)
    const delayed=submit(q,records,again.due)
    assert.equal(delayed.result.phase,'retest',q.id)
    assert.equal(delayed.due,null,q.id)
    assert.equal(delayed.first.score,0,q.id)
  }
})

test('老版缺失预约只修复有订正证据的记录，查看不改库，延迟提示不清预约',()=>{
  const q=get(130),records={}
  submit(q,records,10,'800')
  const old=submit(q,records,20)
  delete old.reviewVersion
  old.due=null
  const before=structuredClone(records)
  assert.equal(practiceState([q],paths,records,30).records[q.id].due,day+20)
  assert.deepEqual(records,before)
  act(q,records,30,'retry')
  act(q,records,day+20,'hint')
  assert.equal(submit(q,records,day+21).due,2*day+21)
  assert.equal(progressView(q,{first:{score:0},due:null}).due,null)
  const clean={}
  assert.equal(submit(q,clean,10).due,null)
  assert.equal(submit(q,clean,20).due,null)
})

test('188 题逐题穷举 6 种排列，三处展示位各正确两次，反馈、解析及结论同时校验',()=>{
  const judgments=bank.filter(q=>q.type==='判断推理')
  assert.equal(judgments.length,188)
  for (const q of judgments) {
    assert.deepEqual(questionView(q).options,[])
    const hits=[0,0,0],orders=new Set()
    for (let i=0;i<3;i++) for (let j=0;j<2;j++) {
      const rng=[(i+.1)/3,(j+.1)/2]
      const r=startReason(q,{verdict:verdict(q),text:'按定义检查'},5,()=>rng.shift())
      orders.add(r.order.join(''))
      const {choices,solution}=reasonView(q,r)
      for (const [idx,o] of choices.entries()) {
        const key=r.order[idx]
        assert.equal(o.text,q.options.find(x=>x.id===key).text.slice(2))
        const result=gradeReason(q,r,o.id,gradePractice)
        assert.equal(result.right,key===q.answer.value)
        assert.equal(result.input,o.id)
        assert.deepEqual(result.errorIds,gradePractice(q,key).errorIds)
        if (!result.right) continue
        hits[idx]++
        assert.ok(solution.startsWith(verdict(q)+'，理由 '+o.id+'。'))
        const bad={...r,reason:{...r.reason,verdict:verdict(q)==='是'?'否':'是'}}
        const marked=gradeReason(q,bad,o.id,gradePractice)
        assert.equal(marked.score,0)
        assert.ok(marked.errorIds.includes('ERR04'))
      }
    }
    assert.equal(orders.size,6)
    assert.deepEqual(hits,[2,2,2])
  }
})

test('22 组 46 题合并独立首答，旧数据保留最早结果，同题接触不跳过阶段和前序条件',()=>{
  const linked=bank.filter(q=>q.sameTaskId)
  assert.equal(linked.length,46)
  assert.equal(new Set(linked.map(q=>q.sameTaskId)).size,22)
  for (const q of linked) assert.deepEqual(new Set(q.sameTaskIds),new Set(linked.filter(r=>r.sameTaskId===q.sameTaskId).map(r=>r.id)))
  const records={},group=[564,338,427].map(get)
  for (const [i,q] of group.entries()) {
    const r=submit(q,records,10+i,i?undefined:'0')
    assert.equal(r.result.phase,i?'exposed':'independent')
    r.firstAttempt.phase='independent'
  }
  assert.deepEqual(independentStats([...group].reverse(),records),{count:1,correct:0,rate:0})
  submit(get(467),records,20)
  assert.ok(info(get(469),records,21).locked)
  assert.equal(submit(get(315),records,21).result.phase,'exposed')
  assert.ok(!info(get(469),records,22).locked)
  act(get(300),records,25,'skip')
  assert.ok(info(get(425),records,day+26).locked)
  const viewed={}
  act(get(338),viewed,30,'view')
  assert.equal(submit(get(427),viewed,day+31).result.phase,'exposed')
  const changed=get(34),legacy={[changed.previousId]:{first:{score:0}}}
  assert.equal(info(changed,legacy,40).previousSeen,true)
  assert.equal(practiceState([changed],paths,legacy,40).records[changed.previousId],undefined)
})

test('SQLite 端禁止直接猜字母，拒绝空白和重复锁定，重新读取保留理由排列，圆桌题仅记一次',async t=>{
  const server=createAppServer({filename:':memory:'})
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>server.close())
  const url='http://127.0.0.1:'+server.address().port+'/api/practice'
  async function put(q,action,input,revision=0,status=200) {
    const res=await fetch(url+'/'+q.id,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,input,revision})})
    assert.equal(res.status,status)
    return res.json()
  }
  const q=get(682),body={verdict:'是',text:'两步得到自环'}
  await put(q,'submit','A',0,409)
  await put(q,'reason',{...body,text:'  '},0,400)
  const saved=await put(q,'reason',body)
  assert.ok(!saved.order && !saved.solution && !saved.first)
  await put(q,'reason',body,1,409)
  const {records}=await (await fetch(url)).json()
  assert.deepEqual(records[q.id],saved)
  const result=await put(q,'submit',saved.choices.find(o=>o.text.includes('异点互连')).id,1)
  assert.equal(result.firstAttempt.reason.text,body.text)
  assert.ok(result.result.right)
  for (const [i,item] of [338,427,564].map(get).entries()) {
    const r=await put(item,'submit',item.answer.value)
    assert.equal(r.result.phase,i?'exposed':'independent')
  }
})

test('第四轮修改范围与组卷边界，1000 次试组均满足分章、难度及总分要求',()=>{
  const report=load('review-v4'),families=load('practice-families'),blueprint=load('exams/blueprint')
  const required=report.revisions.filter(x=>x.required)
  assert.equal(required.length,9)
  assert.deepEqual(new Set(required.map(x=>x.id)),new Set([110,147,225,247,517,663].map(i=>get(i).id)))
  assert.equal(report.cards.filter(x=>x.required).length,1)
  const blocked=new Set(families.filter(x=>x.kind==='相同任务').flatMap(x=>x.ids))
  const index=new Map(bank.map(q=>[q.id,q]))
  let seed=3571
  const random=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/2**32)
  for (let i=0;i<1000;i++) {
    const {questions,total}=buildPaper(bank,families,blueprint,random)
    assert.equal(total,100)
    assert.equal(new Set(questions.map(q=>q.id)).size,questions.length)
    const remaining=structuredClone(blueprint.sections)
    for (const item of questions) {
      const q=index.get(item.id)
      assert.ok(!q.pendingReview && !q.trialHold && !blocked.has(q.id) && q.stage==='practice')
      remaining[q.syllabusId.slice(0,2)][q.difficulty]--
    }
    assert.ok(Object.values(remaining).every(row=>Object.values(row).every(n=>n===0)))
  }
})
