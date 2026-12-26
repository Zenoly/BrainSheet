import test from 'node:test'
import assert from 'node:assert/strict'
import { createCatalog } from '#app/content/catalog'
import { createProfileBuilder } from '#app/ai/coach'
import { learningProfile } from '#app/components/profile'
import { loadData } from '../scripts/data.mjs'

const db = createCatalog(loadData())
const buildProfile = createProfileBuilder(db.exercises)
const question = (topicId,stage) => db.exercises.find(q => q.topicId === topicId && q.stage === stage)
const wrong = q => q.options.find(option => option.id !== q.correctOptionId).id
const record = (q,optionId,maxHint,submittedAt) => ({ questionId:q.id, optionId, maxHint, submittedAt })

const initialRecords = ['symmetry','antisymmetry','transitivity'].map((topicId,index) => {
  const q = question(topicId,'initial')
  return record(q,topicId === 'symmetry' ? q.correctOptionId : wrong(q),0,1000 + index)
})

test('首次进入展示三个待测考点，不把未测伪装成零分', () => {
  const html = learningProfile(db,buildProfile([]))
  assert.match(html,/已完成 0 项初测，共 3 项/)
  assert.equal((html.match(/<b>待测<\/b>/g) ?? []).length,3)
  assert.equal((html.match(/class="profile-topic"/g) ?? []).length,3)
  assert.doesNotMatch(html,/aria-valuenow/)
  assert.match(html,/开始初测/)
})

test('初测后每个考点按名称、进度条、能力值同行展示', () => {
  const html = learningProfile(db,buildProfile(initialRecords))
  assert.match(html,/初测已完成/)
  assert.match(html,/已完成 3 项初测，复测后更新能力值/)
  assert.match(html,/aria-valuenow="100"/)
  assert.equal((html.match(/aria-valuenow="0"/g) ?? []).length,2)
  assert.equal((html.match(/class="profile-line"/g) ?? []).length,3)
  assert.equal((html.match(/role="progressbar"/g) ?? []).length,3)
  assert.match(html,/profile-name">对称性[\s\S]*?profile-track[\s\S]*?profile-value/)
  assert.doesNotMatch(html,/初测成绩|复测成绩|profile-status|profile-stages/)
  assert.match(html,/继续训练/)
})

test('传递性变式后能力值更新为 30，说明保留平均公式', () => {
  const variant = question('transitivity','variant')
  const profile = buildProfile([...initialRecords,record(variant,variant.correctOptionId,2,2000)])
  const html = learningProfile(db,profile)
  assert.match(html,/data-topic="transitivity"[\s\S]*?<b>30<\/b>/)
  assert.match(html,/能力值按已完成阶段成绩取平均/)
  assert.match(html,/0 \+ 60/)
  assert.match(html,/aria-valuenow="30"/)
  assert.doesNotMatch(html,/待复测|初测成绩|复测成绩/)
})

test('复测成绩计入能力值，未参加的阶段不单独占行', () => {
  const variant = question('transitivity','variant')
  const retest = question('transitivity','retest')
  const records = [...initialRecords,record(variant,variant.correctOptionId,2,2000)]
  const mastered = buildProfile([...records,record(retest,retest.correctOptionId,0,90000000)])
  const html = learningProfile(db,mastered)
  assert.match(html,/data-topic="transitivity"[\s\S]*?<b>53.3<\/b>/)
  assert.match(html,/0 \+ 60 \+ 100/)
  assert.equal((html.match(/class="profile-line"/g) ?? []).length,3)
  assert.doesNotMatch(html,/复测成绩|profile-stages/)
})
