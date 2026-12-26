import test from 'node:test'
import assert from 'node:assert/strict'
import { grade, getHint, createProfileBuilder } from '#app/ai/coach'
import { verify } from '#app/ai/relations'
import { recommend } from '#app/core/priority'
import { createCoach } from '#app/core/coach'
import { createProgress } from '#app/core/progress'
import { createCatalog } from '#app/content/catalog'
import { loadData } from '../scripts/data.mjs'

const bank = loadData().exercises
const sample = bank.find(q => q.id === 'sym-missing-back')
const variant = bank.find(q => q.id === 'trans-shortcut')
const buildProfile = createProfileBuilder(bank)
const trans = profile => profile.rows.find(row => row.topicId === 'transitivity')
const submit = (questionId,optionId,submittedAt,maxHint=0) => ({questionId,optionId,submittedAt,maxHint})
const pending = maxHint => submit(variant.id,null,null,maxHint)
const mixed = [
  submit('sym-missing-back','B',0), submit('anti-loop','A',500), submit('trans-chain','A',1000)
]

test('正式九题按稳定选项 ID 判分，18 条错因逐项返回', () => {
  assert.equal(grade(sample,'B').status,'correct')
  assert.equal(grade(sample,'C').status,'wrong') // 结论一致，自环理由不成立
  const answers = {
    'sym-missing-back':'B','sym-loop':'C','sym-partial':'A',
    'anti-loop':'B','anti-conflict':'A','anti-two-loops':'C',
    'trans-chain':'C','trans-shortcut':'B','trans-reordered':'A'
  }
  assert.equal(bank.length,9)
  for (const q of bank) {
    const shuffled = {...q,options:q.options.toReversed()}
    const key = answers[q.id]
    assert.equal(q.correctOptionId,key)
    const answer = q.options.find(o => o.id === key)
    assert.equal(verify(q.topicId,q.relation).holds,answer.text.startsWith('满足'))
    for (const o of q.options) {
      const result = grade(shuffled,o.id)
      assert.equal(result.status,o.id === key ? 'correct' : 'wrong',q.id)
      assert.equal(result.correct,o.id === key)
      assert.ok(result.feedback.trim())
      if (!result.correct) assert.equal(result.feedback,o.feedback)
    }
  }
})

test('不会是明确放弃，非法输入、残缺关系和冲突答案不下结论', () => {
  const skip = grade(sample,'skip')
  assert.equal(skip.status,'skip')
  assert.equal(skip.correct,false)
  assert.match(skip.feedback,/不会/)
  for (const result of [
    ...[null,undefined,'','D',1,{}].map(id => grade(sample,id)),
    grade(null,'A'), grade({...sample,relation:null},'A'),
    grade({...sample,relation:'{(1,2),(2,)}'},'B'),
    grade({...sample,topicId:'tree'},'skip'),
    grade({...sample,correctOptionId:'Z'},'A'),
    grade({...sample,correctOptionId:'A'},'A'),
    grade({...sample,options:sample.options.concat(sample.options)},'B')
  ]) {
    assert.equal(result.status,'invalid')
    assert.equal(result.correct,null)
    assert.doesNotMatch(result.feedback,/满足|回答正确|回答错误/)
  }
})

test('只有变式可获取指定的一级提示，拒绝越界、非整数和空提示', () => {
  for (const level of [1,2,3,4]) assert.equal(getHint(variant,level),variant.hints[level-1])
  for (const level of [0,-1,5,1.5,'1',true,NaN,null,undefined]) assert.equal(getHint(variant,level),null)
  for (const stage of ['initial','retest']) assert.equal(getHint({...variant,stage},4),null)
  assert.equal(getHint({...variant,hints:[' ']},1),null)
  assert.equal(getHint(null,1),null)
})

test('空库、缺阶段、三题部分完成、全对和全错分别汇总，零毫秒仍为提交', () => {
  assert.deepEqual(createProfileBuilder([])([]),{initialComplete:false,allCorrect:false,rows:[]})
  const single = createProfileBuilder([sample])(mixed)
  assert.equal(single.rows.length,1)
  assert.equal(single.rows[0].variant,null)
  assert.equal(single.rows[0].retest,null)
  assert.equal(single.rows[0].score,100)
  assert.equal(single.initialComplete,false)
  assert.equal(single.allCorrect,false)
  const empty = buildProfile([])
  assert.equal(empty.rows.length,3)
  assert.ok(empty.rows.every(r => r.score === null && r.maxHint === 0 && r.due === null))
  const partial = buildProfile(mixed.slice(0,2))
  assert.equal(partial.initialComplete,false)
  assert.equal(trans(partial).initial.correct,null)
  assert.equal(trans(partial).score,null)
  const initial = bank.filter(q => q.stage === 'initial')
  const perfect = buildProfile(initial.map(q => submit(q.id,q.correctOptionId,1)))
  assert.ok(perfect.initialComplete && perfect.allCorrect)
  assert.ok(perfect.rows.every(r => r.score === 100))
  const wrong = buildProfile(initial.map(q => submit(q.id,'A',1)))
  assert.ok(wrong.initialComplete && !wrong.allCorrect)
  assert.ok(wrong.rows.every(r => r.score === 0))
  const skipped = buildProfile(initial.map(q => submit(q.id,'skip',1)))
  assert.ok(skipped.initialComplete && !skipped.allCorrect)
  assert.ok(skipped.rows.every(r => r.initial.optionId === 'skip' && r.score === 0))
})

test('不计旧题、伪造选项、无效时间和违规提示，未答题不得混入均分', () => {
  const invalid = [
    null, {}, submit('old','A',1), submit(sample.id,'B',1,1), submit('trans-chain','Z',1),
    submit(variant.id,null,1,2), submit(variant.id,'B',null,2), submit(variant.id,'B',-1),
    submit(variant.id,'B','1000'), submit(variant.id,'B',1,5), pending(0.5), pending(-1),
    submit('trans-reordered','A',100000000,1)
  ]
  assert.deepEqual(buildProfile(invalid),buildProfile([]))
  const broken = createProfileBuilder([{...sample,relation:'{(1,)}'}])
  assert.equal(broken(mixed).rows[0].score,null)
})

test('恢复最高提示，独立与 P1–P4 正确分别得 100、80、60、40、20', () => {
  const waiting = trans(buildProfile([...mixed,pending(2),pending(1)]))
  assert.deepEqual(waiting.variant,{
    questionId:variant.id,optionId:null,maxHint:2,submittedAt:null,correct:null,score:null
  })
  assert.equal(waiting.maxHint,2)
  assert.equal(waiting.score,0)
  assert.equal(waiting.due,null)
  for (const [level,points] of [100,80,60,40,20].entries()) {
    const stage = trans(buildProfile([...mixed,submit(variant.id,'B',2000,level)])).variant
    assert.equal(stage.score,points)
  }
  for (const id of ['skip','C']) {
    assert.equal(trans(buildProfile([...mixed,submit(variant.id,id,2000,3)])).variant.score,0)
  }
})

test('乱序与重试锁定最早有效首答，P2 对应均分 30，结果与输入相互独立', () => {
  const first = submit(variant.id,'B',2000,2)
  const records = Object.freeze([...mixed,first,first,submit(variant.id,'A',3000,3),
    pending(4),submit(variant.id,'missing',1500),submit('trans-chain','C',1100)].map(Object.freeze))
  const profile = buildProfile(records)
  assert.deepEqual(createProfileBuilder(bank.toReversed())(records.toReversed()),profile)
  assert.ok(profile.initialComplete && !profile.allCorrect)
  assert.deepEqual(trans(profile),{
    topicId:'transitivity',score:30,maxHint:2,due:86402000,
    initial:{questionId:'trans-chain',optionId:'A',submittedAt:1000,maxHint:0,correct:false,score:0},
    variant:{questionId:'trans-shortcut',optionId:'B',submittedAt:2000,maxHint:2,correct:true,score:60},
    retest:{questionId:'trans-reordered',optionId:null,submittedAt:null,maxHint:0,correct:null,score:null}
  })
  trans(profile).initial.optionId = 'C'
  assert.equal(trans(buildProfile(records)).initial.optionId,'A')
  assert.equal(trans(buildProfile([])).initial.optionId,null)
})

test('独立复测单列，错误及放弃记零，三阶段均值保留精度', () => {
  const trained = [...mixed,submit(variant.id,'B',2000,2)]
  for (const id of ['A','B','skip']) {
    const row = trans(buildProfile([...trained,submit('trans-reordered',id,86402000)]))
    assert.equal(row.retest.correct,id === 'A')
    assert.equal(row.retest.score,id === 'A' ? 100 : 0)
    assert.equal(row.score,id === 'A' ? 160/3 : 20)
    assert.equal(row.maxHint,2)
    assert.equal(row.retest.maxHint,0)
    assert.equal(row.due,86402000)
  }
})

test('接入 A 的控制器和离线适配器，P2 刷新恢复，到期后才能独立复测', async () => {
  let time = 1000
  const now = () => time
  const db = createCatalog(loadData(bank))
  const local = new Map()
  const storage = () => ({
    getItem:key => local.get(key) ?? null,
    setItem:(key,value) => local.set(key,value)
  })
  let state
  function openPage() {
    const progress = createProgress(db.exercises,{protocol:'file:',storage,now})
    return createCoach(db,progress,s => {state=s},{
      grade,getHint,buildProfile:createProfileBuilder(db.exercises),now
    }).dispatch
  }
  let act = openPage()
  await act('open')
  for (const {questionId,optionId} of mixed) {
    act('question',questionId)
    assert.equal(state.question.canHint,false)
    assert.equal(state.question.result,undefined)
    assert.equal(state.question.solution,undefined)
    assert.equal(state.profile.initialComplete,false)
    act('choose',optionId)
    await act('submit')
  }
  assert.equal(state.profile.initialComplete,true)
  assert.equal(state.question.result.status,'wrong')
  assert.match(state.question.result.feedback,/一步直达/)
  act('question',variant.id)
  await act('hint')
  await act('hint')
  act = openPage()
  await act('open')
  assert.equal(state.question.id,variant.id)
  assert.equal(state.question.hint,variant.hints[1])
  assert.match(state.question.hint,/首尾相接/)
  assert.equal(state.question.solution,undefined)
  assert.equal(trans(state.profile).variant.score,null)
  time = 2000
  act('choose','B')
  await act('submit')
  assert.equal(state.question.result.status,'correct')
  assert.equal(trans(state.profile).score,30)
  assert.equal(trans(state.profile).due,state.pending.find(p => p.topicId === 'transitivity').due)
  time = 86401999
  act('question','trans-reordered')
  assert.equal(state.question.id,variant.id)
  assert.equal(trans(state.profile).retest.correct,null)
  time++
  act('question','trans-reordered')
  assert.equal(state.question.id,'trans-reordered')
  assert.equal(state.question.canHint,false)
  assert.equal(state.question.result,undefined)
  act('choose','skip')
  await act('submit')
  act('choose','A')
  await act('submit')
  assert.equal(state.question.result.status,'skip')
  assert.equal(trans(state.profile).retest.correct,false)
  assert.equal(trans(state.profile).score,20)
})

test('正式题库兼容旧首题进度，交齐初测才将完整画像交给推荐接口', async () => {
  const db = createCatalog(loadData())
  const records = [submit('sym-missing-back','B',1000)]
  const progress = createProgress(db.exercises,{
    protocol:'file:', now:() => 2000,
    storage:() => ({
      getItem:() => JSON.stringify(records),
      setItem:(_,value) => records.splice(0,records.length,...JSON.parse(value))
    })
  })
  let state
  const {dispatch} = createCoach(db,progress,s => {state=s},{
    grade, getHint, buildProfile:createProfileBuilder(db.exercises), now:() => 2000,
    recommend:(profile,frequency,now) => {
      assert.equal(profile.initialComplete,true)
      assert.equal(frequency,db.frequency)
      assert.equal(now,2000)
      return {scores:profile.rows.map(row => row.score)}
    }
  })
  await dispatch('open')
  assert.equal(state.total,9)
  assert.equal(state.questions.length,3)
  assert.equal(state.questions.find(q => q.id === sample.id).submitted,true)
  assert.equal(state.recommendations,undefined)
  for (const topic of ['antisymmetry','transitivity']) {
    const next = state.questions.find(q => q.topicId === topic)
    dispatch('question',next.id)
    assert.equal(state.question.stage,'initial')
    dispatch('choose','A')
    await dispatch('submit')
    if (topic === 'antisymmetry') assert.equal(state.recommendations,undefined)
  }
  assert.equal(state.questions.length,6)
  assert.deepEqual(state.recommendations.scores,[100,0,0])
  dispatch('question',variant.id)
  for (const hint of variant.hints) {
    await dispatch('hint')
    assert.equal(state.question.hint,hint)
    assert.equal(state.question.solution,undefined)
    assert.equal(trans(state.profile).variant.correct,null)
  }
  assert.equal(state.question.canHint,false)
  dispatch('choose',variant.correctOptionId)
  await dispatch('submit')
  assert.equal(state.question.solution,variant.solution)
  assert.deepEqual(state.recommendations.scores,[100,0,10])
})

test('九题画像直接驱动推荐，变式提交后切换薄弱项，到期时复测优先', () => {
  const { frequency } = loadData()
  const initial = recommend(buildProfile(mixed),frequency,1000)
  assert.deepEqual(initial.items.map(item => item.questionId),['trans-shortcut','anti-conflict'])
  assert.deepEqual(initial.optional.map(item => item.questionId),['sym-loop'])
  const profile = buildProfile([...mixed,submit(variant.id,'B',2000,2)])
  const { due } = trans(profile)
  const before = recommend(profile,frequency,due-1)
  assert.equal(trans(before).priority,70)
  assert.deepEqual(before.items.map(item => item.questionId),['anti-conflict'])
  const at = recommend(profile,frequency,due)
  assert.deepEqual(at.items.map(item => item.questionId),['trans-reordered','anti-conflict'])
})
