import test from 'node:test'
import assert from 'node:assert/strict'
import { recommend } from '#app/core/priority'
import { loadData } from '../scripts/data.mjs'

const { frequency } = loadData()
const day = 86_400_000

function stage(overrides) {
  return { questionId:'q', optionId:'A', submittedAt:1000, maxHint:0, correct:false, score:0, ...overrides }
}

function row(topicId, overrides = {}) {
  return { topicId, score:null, maxHint:0, due:null, initial:null, variant:null, retest:null, ...overrides }
}

function profile(rows, extra = {}) {
  return { initialComplete:true, allCorrect:false, rows, ...extra }
}

// 任务书示例：传递性初测错、变式 P2 后正确，时间从测试时钟起算。
const example = row('transitivity', {
  score:30, maxHint:2, due:86402000,
  initial:stage({ questionId:'trans-chain', optionId:'A', submittedAt:1000, correct:false, score:0 }),
  variant:stage({ questionId:'trans-shortcut', optionId:'B', submittedAt:2000, maxHint:2, correct:true, score:60 }),
  retest:stage({ questionId:'trans-reordered', optionId:null, submittedAt:null, correct:null, score:null })
})

test('初测未完成时只给权重行，推荐与巩固两组为空', () => {
  const result = recommend({ initialComplete:false, allCorrect:false, rows:[example] },frequency,86402000)
  assert.equal(result.rows.length,1)
  assert.equal(result.rows[0].total,13)
  assert.equal(result.rows[0].priority,70)
  assert.deepEqual(result.items,[])
  assert.deepEqual(result.optional,[])

  assert.deepEqual(recommend(undefined,frequency,0),{ rows:[], items:[], optional:[] })
})

test('任务书样例：到期前保留权重且不推荐，到期后进入复测组', () => {
  const before = recommend(profile([example]),frequency,86401999)
  assert.equal(before.rows[0].priority,70)
  assert.deepEqual(before.items,[])

  const due = recommend(profile([example]),frequency,86402000)
  assert.equal(due.items.length,1)
  assert.deepEqual(due.items[0],{
    topicId:'transitivity',
    questionId:'trans-reordered',
    stage:'retest',
    reason:due.items[0].reason
  })
  assert.match(due.items[0].reason,/到期复测/)
  assert.match(due.items[0].reason,/五年模拟共 13 题/)
})

test('初测错且变式未交进推荐，初测对的只进自主巩固', () => {
  const wrong = row('transitivity',{ score:0,
    initial:stage({ questionId:'trans-chain', correct:false }),
    variant:stage({ questionId:'trans-shortcut', submittedAt:null, maxHint:0 }) })
  const right = row('symmetry',{ score:100,
    initial:stage({ questionId:'sym-chain', correct:true, score:100 }),
    variant:stage({ questionId:'sym-variant', submittedAt:null, maxHint:0 }) })
  const result = recommend(profile([wrong,right]),frequency,1000)
  assert.deepEqual(result.items.map(item => item.questionId),['trans-shortcut'])
  assert.deepEqual(result.optional.map(item => item.questionId),['sym-variant'])
  assert.match(result.items[0].reason,/薄弱项/)
  assert.match(result.optional[0].reason,/初测已正确/)
})

test('推荐按优先级降序、并列按考点 ID、无分置后且最多三条', () => {
  const rows = [
    row('symmetry',{ score:100, initial:stage({questionId:'a'}), variant:stage({questionId:'a2',submittedAt:null}) }),
    row('antisymmetry',{ score:0, initial:stage({questionId:'b'}), variant:stage({questionId:'b2',submittedAt:null}) }),
    row('transitivity',{ score:50, initial:stage({questionId:'c'}), variant:stage({questionId:'c2',submittedAt:null}) }),
    row('tree',{ score:0, initial:stage({questionId:'d'}), variant:stage({questionId:'d2',submittedAt:null}) }),
    row('injection',{ score:0, initial:stage({questionId:'e'}), variant:stage({questionId:'e2',submittedAt:null}) })
  ]
  const result = recommend(profile(rows),frequency,1000)
  assert.equal(result.items.length,3)
  assert.deepEqual(result.items.map(item => item.topicId),['antisymmetry','injection','tree'])
  const weightOf = id => result.rows.find(item => item.topicId === id).priority
  assert.ok(Math.abs(weightOf('antisymmetry') - 1100 / 13) < 1e-9)
  assert.ok(Math.abs(weightOf('injection') - 1000 / 13) < 1e-9)
  assert.equal(weightOf('transitivity'),50)
  assert.equal(weightOf('symmetry'),0)

  const tie = recommend(profile([
    row('symmetry',{ score:50, initial:stage({questionId:'a'}), variant:stage({questionId:'a2',submittedAt:null}) }),
    row('antisymmetry',{ score:50, initial:stage({questionId:'b'}), variant:stage({questionId:'b2',submittedAt:null}) })
  ]),frequency,1000)
  assert.deepEqual(tie.items.map(item => item.topicId),['antisymmetry','symmetry'])
})

test('缺少考频不冒充零题，仍保留到期复测资格', () => {
  const counts = { ...frequency.counts }
  delete counts.transitivity
  const missing = recommend(profile([{...example, retest:stage({questionId:'trans-reordered',optionId:null,submittedAt:null})}]),{...frequency,counts},86402000)
  assert.equal(missing.rows[0].total,null)
  assert.equal(missing.rows[0].priority,null)
  assert.equal(missing.items.length,1)
  assert.match(missing.items[0].reason,/考频未知/)
})

test('全零题库与零题数分开，训练范围外的最大值仍作分母', () => {
  const zero = { isMock:true, years:frequency.years, counts:{ symmetry:[0,0,0,0,0] } }
  const result = recommend(profile([row('symmetry',{ score:0 })]),zero,1000)
  assert.equal(result.rows[0].total,0)
  assert.equal(result.rows[0].priority,null)

  const outside = { isMock:true, years:frequency.years,
    counts:{ tree:[3,3,3,3,3], symmetry:[1,0,0,0,0] } }
  const scaled = recommend(profile([row('symmetry',{ score:0 }),row('tree',{ score:100 })]),outside,1000)
  assert.ok(Math.abs(scaled.rows[0].priority - 100 * 1 / 15) < 1e-9)
  assert.equal(scaled.rows[1].priority,0)
})

test('已提交的复测与变式不重复推荐，未测行保留空分', () => {
  const done = recommend(profile([
    row('transitivity',{ score:30,
      initial:stage({questionId:'c'}),
      variant:stage({questionId:'v'}),
      retest:stage({questionId:'r',submittedAt:5000,correct:true,score:100}) })
  ]),frequency,99999999)
  assert.deepEqual(done.items,[])
  assert.equal(done.rows[0].priority,70)

  const untested = recommend(profile([row('antisymmetry',{ initial:null, variant:null })]),frequency,1000)
  assert.equal(untested.rows[0].total,11)
  assert.equal(untested.rows[0].priority,null)
  assert.deepEqual(untested.items,[])
})

test('时间与画像输入受校验', () => {
  assert.throws(() => recommend(profile([]),frequency,undefined),/now/)
  assert.throws(() => recommend(profile([]),frequency,'1'),/now/)
})
