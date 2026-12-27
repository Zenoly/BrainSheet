import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { loadData, read } from '../scripts/data.mjs'
import { createAppServer } from '../scripts/server.mjs'
import { createCatalog } from '#app/content/catalog'
import { buildPaper } from '#app/content/paper'
import { gradePractice, practiceOverview, practiceState } from '#app/core/practice'
import { RETEST_DELAY } from '#app/core/attempts'
import { answer } from '#app/ai/answer'

const data = name=>JSON.parse(read('data/'+name+'.json'))
const bank = data('practice'), all = [...bank,...data('practice-reference')]
const db = createCatalog(loadData(null))
const paths = new Map(db.paths.map(p=>[p.id,p]))
const byId = new Map(all.map(t=>[t.id,t]))
const families = data('practice-families')
const repeated = new Set(families.filter(f=>f.kind==='相同任务').flatMap(f=>f.ids))

test('72 项先修图、666 题双向索引、19 项自查和 32 张速览卡的直接辨析',()=>{
  const index = data('syllabus'), links = data('knowledge-map').questions
  assert.equal(index.length,72)
  assert.equal(db.courseById.size,72)
  assert.equal(db.syllabusCards.filter(t=>t.selfCheck).length,19)
  for (const t of db.topics) assert.equal(answer(db,t.id,'有什么区别？').kind,'compare',t.id)
  for (const t of index) {
    const card = db.courseById.get(t.id)
    assert.equal(card.code,t.code)
    assert.deepEqual(card.prerequisites,t.prerequisites)
    assert.equal(answer(db,t.id,'怎么判断').kind,'method',t.id)
    if (!t.questionIds.length && !t.referenceIds.length)
      for (const k of ['stem','value','proof']) assert.ok(card.selfCheck[k].trim())
    for (const k of ['questionIds','referenceIds']) {
      const refs = k==='referenceIds'
      assert.deepEqual(t[k],all.filter(q=>q.knowledgeId===t.id && (q.answer.mode==='reference')===refs).map(q=>q.id))
    }
  }
  for (const q of all) {
    assert.equal(q.knowledgeId,'syllabus-'+q.syllabusId)
    assert.deepEqual(q.topicIds,links[q.id])
    assert.ok(q.topicIds.includes(q.knowledgeId))
    assert.ok(q.topicIds.every(id=>db.byId.has(id)||db.courseById.has(id)))
  }
})

test('覆盖全部错选、漏选和十类错误，未知数字不推断错因',()=>{
  let wrong=0, missing=0
  const seen=new Set()
  for(const q of bank) {
    assert.equal(q.points,dataPoints[q.difficulty])
    for(const field of ['wrong','missing']) {
      assert.deepEqual(Object.keys(q.errorTypes[field]),Object.keys(q.feedback[field]))
      for(const [key,id] of Object.entries(q.errorTypes[field])) {
        if (id === null) {
          assert.equal(q.id.slice(0,7),'QB00130')
          assert.equal(key,'800')
          assert.deepEqual(gradePractice(q,key).errorIds,[])
          wrong++
          continue
        }
        seen.add(id)
        if(field==='wrong') {
          wrong++
          assert.ok(gradePractice(q,key).errorIds.includes(id))
          if(q.type==='判断推理') assert.ok(!q.feedback.wrong[key].endsWith(q.hints[2].text))
        } else {
          missing++
          const input = q.answer.value.replace(key,'') || q.options.find(x=>x.id!==key).id
          assert.ok(gradePractice(q,input).errorIds.includes(id))
        }
      }
    }
  }
  assert.equal(wrong,887)
  assert.equal(missing,24)
  assert.deepEqual(seen,new Set(db.misconceptions.map(m=>m.id)))
  assert.deepEqual(gradePractice(byId.get(paths.get('path-QB00025').initial),'9999').errorIds,[])
})

test('所有路径三个题号互斥，复测避开同任务，已看过的旧题组退回自由练习',()=>{
  const staged = new Set()
  for(const p of paths.values()) {
    for(const stage of ['initial','variant','retest']) {
      const q = byId.get(p[stage])
      assert.ok(!staged.has(q.id))
      staged.add(q.id)
      assert.equal(q.stage,stage)
      assert.equal(q.pathId,p.id)
      if(stage==='retest') assert.ok(!repeated.has(q.id))
    }
    const group = bank.filter(q=>q.pathId===p.id)
    const state = practiceState(group,paths,{[p.retest]:{first:{score:80}}},10)
    assert.ok(state.items.every(x=>x.stage==='practice' && !x.locked))
  }
  assert.equal(staged.size,99)
  assert.equal(staged.size,bank.filter(t=>t.stage!=='practice').length)
})

test('服务端初测、四级变式、到期前一毫秒禁止复测，复测更新画像且推荐不重复',async t=>{
  let now=100
  const server=createAppServer({filename:':memory:',now:()=>now})
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>server.close())
  const url='http://127.0.0.1:'+server.address().port+'/api/practice'
  const {initial,variant,retest}=paths.get('path-QB00025')
  async function put(id,action,revision=0,input,status=200) {
    const res=await fetch(url+'/'+id,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,revision,input})})
    assert.equal(res.status,status,id)
    return res.json()
  }
  async function snapshot() {
    const {items,records}=await (await fetch(url)).json()
    const overview=practiceOverview(items,records,db.frequency,now)
    const ids=overview.items.map(x=>x.questionId)
    assert.equal(ids.length,new Set(ids).size)
    return {ids,test:items.find(x=>x.id===retest),row:overview.rows.find(x=>x.topicId==='symmetry')}
  }
  const startReason=async id=>{
    const state=await put(id,'reason',0,{verdict:'是',text:'检验反向边与两步路径。'})
    return state.choices.find(o=>o.text===byId.get(id).options.find(c=>c.id===byId.get(id).answer.value).text.slice(2)).id
  }
  await put(initial,'hint',0,undefined,409)
  await put(variant,'submit',0,'A',409)
  await put(retest,'skip',0,undefined,409)
  const wrong=await put(initial,'submit',0,'8')
  assert.equal(wrong.result.score,0)
  assert.ok((await snapshot()).ids.includes(variant))
  const choice=await startReason(variant)
  for(let i=0;i<4;i++) assert.equal((await put(variant,'hint',i+1)).hints.length,i+1)
  await put(variant,'submit',5,choice)
  now+=RETEST_DELAY-1
  await put(retest,'submit',0,'C',409)
  const before=await snapshot()
  assert.ok(before.test.locked && !before.test.options.length)
  assert.notEqual(before.test.stem,byId.get(retest).stem)
  assert.equal(before.row.score,0)
  assert.equal(before.row.hintedAttempts,1)
  assert.equal(before.row.errorCounts[wrong.result.errorIds[0]],1)
  now++
  const due=await snapshot()
  assert.equal(due.ids[0],retest)
  assert.equal(due.test.stem,byId.get(retest).stem.replace('（选出结论和理由都正确的一项。）',''))
  await put(retest,'hint',0,undefined,409)
  const result=await put(retest,'submit',1,await startReason(retest))
  assert.equal(result.result.phase,'retest')
  const done=await snapshot()
  assert.equal(done.row.score,100)
  assert.ok(!done.ids.includes(retest))
})

const blueprint=data('exams/blueprint'), dataPoints=blueprint.points
test('模拟组卷共 100 分，覆盖九章，无阶段题及同任务，来源计数与模拟考频分开',()=>{
  const source=data('exams/source-index')
  assert.equal(db.frequency.isMock,true)
  assert.equal(new Set(source.rows.map(x=>x.sourceId)).size,source.rows.length)
  for(const r of source.rows) {
    assert.ok(r.file.startsWith(String(r.year)) && r.page>0)
    assert.equal(byId.get(r.id).knowledgeId,r.knowledgeId)
  }
  for(const t of db.syllabusCards) assert.deepEqual(source.counts[t.id],
    source.years.map(year=>source.rows.filter(r=>r.year===year && r.knowledgeId===t.id).length))
  const paper=buildPaper(bank,families,blueprint,()=>0.3)
  assert.equal(paper.total,100)
  assert.equal(new Set(paper.questions.map(q=>q.id)).size,34)
  for(const q of paper.questions) assert.ok(!repeated.has(q.id)&&byId.get(q.id).stage==='practice'&&!q.answer)
  assert.equal(new Set(paper.questions.map(x=>byId.get(x.id).syllabusId.slice(0,2))).size,9)
})
