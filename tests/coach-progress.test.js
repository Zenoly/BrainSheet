import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { DatabaseSync } from 'node:sqlite'
import { createAppServer } from '../scripts/server.mjs'
import { loadData } from '../scripts/data.mjs'
import { buildPage } from '../scripts/build.mjs'
import { createCatalog } from '#app/content/catalog'
import { createProgress, PROGRESS_KEY } from '#app/core/progress'
import { createCoach } from '#app/core/coach'

const sample = loadData().exercises.find(q => q.id === 'sym-missing-back')
// 仅测试状态流转，变式与复测占位数据不进入正式题库。
const variant = {...sample,id:'test-variant',stage:'variant',hints:['P1','P2','P3','P4']}
const retest = {...sample,id:'test-retest',stage:'retest'}
const exercises = [sample,variant,retest]
const day = 86_400_000
const db = createCatalog(loadData(exercises))

test('题库构建校验、转义与离线依赖', () => {
  const page = buildPage({exercises:[{...sample,solution:'</script>练习'}]})
  assert.ok(page.includes('\\u003c/script>练习'))
  assert.ok(page.includes('data-coach="open"'))
  assert.ok(page.includes('<title>会了么</title>'))
  assert.doesNotMatch(page,/node:sqlite|{{brandIcon}}/)
  for (const bad of [
    [sample,sample], [{...sample,topicId:'tree'}], [{...sample,hints:['提前提示']}],
    [{...sample,correctOptionId:'skip'}], [{...variant,hints:['P1']}],
    [{...sample,options:sample.options.map(o => ({...o,id:'skip'}))}]
  ]) assert.throws(() => loadData(bad),/练习题校验失败/)
})

test('本机接口从空库启动，首次提交锁定，重启恢复，写失败可重试', async t => {
  const dir = mkdtempSync(join(tmpdir(),'coach-api-'))
  const filename = join(dir,'local','test.db')
  let time = 1000
  let server
  let url
  async function start() {
    server = createAppServer({filename,exercises,now:() => time})
    server.listen(0,'127.0.0.1')
    await once(server,'listening')
    url = 'http://127.0.0.1:'+server.address().port
  }
  const stop = () => new Promise(resolve => server.close(resolve))
  t.after(async () => {
    if (server?.listening) await stop()
    rmSync(dir,{recursive:true,force:true})
  })
  await start()
  const api = '/api/progress'
  const {loadProgress,saveProgress} = createProgress(exercises,{
    protocol:'http:',request:(path,opts) => fetch(url+path,opts)
  })
  async function put(id, body, status) {
    const response = await fetch(url+api+'/'+id,{
      method:'PUT',headers:{'Content-Type':'application/json'},
      body:typeof body === 'string' ? body : JSON.stringify(body)
    })
    assert.equal(response.status,status)
    return response.json()
  }
  for (const path of ['/','/index.html','/smoke']) {
    const page = await fetch(url+path)
    assert.equal(page.status,200)
    assert.match(await page.text(),/会了么/)
  }
  assert.equal((await fetch(url+'/local/brainsheet.db')).status,404)
  assert.equal((await fetch(url+api+'/'+sample.id)).status,405)
  assert.deepEqual(await loadProgress(),[])
  const answer = {optionId:'B',maxHint:0}
  await put('missing',answer,404)
  for (const body of ['{','null',{}, {maxHint:1}, {...answer,optionId:null},
    {...answer,optionId:'bogus'}, {...answer,score:100}, {...answer,submittedAt:1}]) {
    await put(sample.id,body,400)
  }
  await put(variant.id,answer,409)
  await put(retest.id,answer,409)
  assert.deepEqual(await loadProgress(),[])
  const first = await saveProgress({questionId:sample.id,...answer})
  assert.deepEqual(first,{questionId:sample.id,...answer,submittedAt:1000})
  time++
  assert.deepEqual(await put(sample.id,answer,200),first)
  await put(sample.id,{...answer,optionId:'skip'},409)
  await put(variant.id,{maxHint:2},409)
  await put(variant.id,{maxHint:1,optionId:'A'},409)
  const hint = await put(variant.id,{maxHint:1},200)
  assert.deepEqual(hint,{questionId:variant.id,optionId:null,maxHint:1,submittedAt:null})
  assert.deepEqual(await put(variant.id,{maxHint:1},200),hint)
  await stop()
  await start()
  assert.deepEqual(await loadProgress(),[first,hint])
  const connection = new DatabaseSync(filename)
  try {
    connection.exec("CREATE TRIGGER fail BEFORE UPDATE ON attempts BEGIN SELECT RAISE(ABORT,'test'); END")
    const log = t.mock.method(console,'error',() => {})
    await put(variant.id,{maxHint:2},500)
    log.mock.restore()
    assert.deepEqual(await loadProgress(),[first,hint])
    connection.exec('DROP TRIGGER fail')
  } finally {
    connection.close()
  }
  await put(variant.id,{maxHint:2},200)
  await put(variant.id,{maxHint:1},409)
  await put(variant.id,{maxHint:2,optionId:'skip'},200)
  await put(variant.id,{maxHint:3},409)
  time += day-1
  await put(retest.id,answer,409)
  time++
  const final = await put(retest.id,answer,200)
  assert.equal(final.submittedAt,time)
  await put(retest.id,{...answer,optionId:'A'},409)
  assert.equal((await loadProgress()).length,3)
})

test('离线恢复与页面操作：保存后显示提示，复测到期前隐藏，按题目 ID 恢复', async () => {
  let time = 10
  const local = new Map([['brainsheet-v2','["tree"]']])
  const storage = () => ({getItem:key => local.get(key) ?? null,setItem:(key,value) => local.set(key,value)})
  const now = () => time
  const progress = createProgress(exercises,{protocol:'file:',storage,now})
  let state
  function page() {
    return createCoach(db,progress,s => {state=s},{
      now, grade:(q,id) => ({correct:q.correctOptionId === id}),
      getHint:(q,level) => q.hints[level-1],
      buildProfile:records => ({count:records.filter(r => r.submittedAt !== null).length}),
      recommend:(profile,frequency,at) => [profile.count,frequency.isMock,at]
    }).dispatch
  }
  let act = page()
  await act('open')
  assert.equal(state.question.solution,undefined)
  assert.equal(state.recommendations,undefined)
  act('choose','skip')
  assert.deepEqual(await progress.loadProgress(),[])
  await act('submit')
  assert.equal(state.question.submitted,true)
  assert.deepEqual(state.recommendations,[1,true,10])
  act('question',variant.id)
  await act('hint')
  act = page()
  await act('open')
  assert.equal(state.question.id,variant.id)
  assert.equal(state.question.hint,'P1')
  await act('hint')
  act('choose','B')
  await act('submit')
  assert.equal(state.question.result.correct,true)
  assert.equal(state.question.maxHint,2)
  assert.equal(state.pending[0].due,10+day)
  assert.deepEqual(state.recommendations,[2,true,10])
  time += day-1
  act('question',retest.id)
  assert.ok(!state.questions.some(q => q.id === retest.id))
  await assert.rejects(progress.saveProgress({questionId:retest.id,maxHint:0,optionId:'B'}),/暂未开放/)
  time++
  await act('open')
  assert.equal(state.question.id,retest.id)
  assert.equal(state.question.canHint,false)
  assert.equal(state.question.solution,undefined)
  act('choose','A')
  await act('submit')
  assert.equal(state.profile.count,3)
  await assert.rejects(progress.saveProgress({questionId:retest.id,maxHint:0,optionId:'B'}),/已提交/)
  assert.equal(local.get('brainsheet-v2'),'["tree"]')
  assert.equal(JSON.parse(local.get(PROGRESS_KEY)).length,3)
})

test('服务异常不切换到本地，写失败保留原选择，重试时防连击', async () => {
  let localCalls = 0
  let sends = 0
  const progress = createProgress(exercises,{
    protocol:'http:', storage:() => { localCalls++ },
    request:async (path,opts) => {
      if (!opts) return Response.json([])
      if (++sends === 1) return Response.json({error:'写入失败'},{status:500})
      return Response.json({...JSON.parse(opts.body),questionId:sample.id,submittedAt:987})
    }
  })
  let state
  const {dispatch} = createCoach(db,progress,s => {state=s})
  await dispatch('open')
  dispatch('choose','B')
  const saving = dispatch('submit')
  dispatch('submit')
  assert.equal(state.busy,true)
  await saving
  assert.equal(state.question.submitted,false)
  assert.match(state.error,/保存失败/)
  dispatch('choose','skip')
  await dispatch('retry')
  assert.equal(state.question.selected,'B')
  assert.equal(state.question.submittedAt,987)
  assert.equal(sends,2)
  assert.equal(localCalls,0)
})

test('离线存储损坏或禁用时拒绝覆盖与虚假成功', async () => {
  let raw = 'not-json'
  const progress = createProgress(exercises,{protocol:'file:',storage:() => ({
    getItem:() => raw, setItem:() => {throw new Error('禁用')}
  })})
  const record = {questionId:sample.id,optionId:'skip',maxHint:0}
  await assert.rejects(progress.loadProgress())
  await assert.rejects(progress.saveProgress(record),SyntaxError)
  raw = '[]'
  await assert.rejects(progress.saveProgress(record),/禁用/)
  assert.deepEqual(await progress.loadProgress(),[])
})

test('三道初测全部提交后才有变式和推荐，旧版本与未测题不参与', async () => {
  const initial = [sample, ...['antisymmetry','transitivity'].map(topicId =>
    ({...sample,topicId,id:'test-'+topicId}))]
  const bank = [...initial,variant]
  let raw = JSON.stringify([{questionId:'test-old',optionId:'skip',maxHint:0,submittedAt:1}])
  const progress = createProgress(bank,{protocol:'file:',storage:() => ({
    getItem:() => raw, setItem:(_,value) => {raw=value}
  })})
  let state
  const {dispatch} = createCoach(createCatalog(loadData(bank)),progress,s => {state=s},{
    buildProfile:records => records.map(row => row.questionId),
    recommend:profile => profile
  })
  await dispatch('open')
  assert.deepEqual(state.profile,[])
  for (const q of initial) {
    assert.equal(state.recommendations,undefined)
    assert.ok(!state.questions.some(item => item.id === variant.id))
    await assert.rejects(progress.saveProgress({questionId:variant.id,maxHint:1}),/暂未开放/)
    dispatch('question',q.id)
    dispatch('choose','skip')
    await dispatch('submit')
  }
  assert.deepEqual(state.recommendations,initial.map(q => q.id))
  assert.ok(state.questions.some(item => item.id === variant.id))
  assert.ok(JSON.parse(raw).some(row => row.questionId === 'test-old'))
})
