import test from 'node:test'
import assert from 'node:assert/strict'
import { createCatalog } from '#app/content/catalog'
import { createProfileBuilder } from '#app/ai/coach'
import { chapterProgress, chapterProgressGuide } from '#app/components/profile'
import { loadData } from '../scripts/data.mjs'

const db = createCatalog(loadData())
const buildProfile = createProfileBuilder(db.exercises)
const question = (topicId,stage) => db.exercises.find(q => q.topicId === topicId && q.stage === stage)
const wrong = q => q.options.find(option => option.id !== q.correctOptionId).id
const record = (q,optionId,maxHint,submittedAt) => ({ questionId:q.id, optionId, maxHint, submittedAt })
const correct = (topicId,stage,hint = 0) => {
  const q = question(topicId,stage)
  return record(q,q.correctOptionId,hint,1000)
}
const incorrect = topicId => {
  const q = question(topicId,'initial')
  return record(q,wrong(q),0,1000)
}

const initialRecords = [correct('symmetry','initial'),incorrect('antisymmetry'),incorrect('transitivity')]

test('上方显示截图中的九章与总量，未测试均为灰色', () => {
  const html = chapterProgress(db,buildProfile([]))
  assert.equal((html.match(/class="profile-topic"/g) ?? []).length,9)
  assert.equal((html.match(/data-status="untested"/g) ?? []).length,9)
  assert.match(html,/已完成 0 项初测/)
  assert.match(html,/共 748 项/)
  for (const title of ['图论基础','代数系统','命题逻辑','集合与关系','树与平面图','排列组合','谓词逻辑','母函数与递推','容斥与计数']) {
    assert.match(html,new RegExp(title))
  }
  assert.match(html,/data-chapter="relations"[\s\S]*?<b>0<\/b><span>\/ 181/)
  assert.match(html,/data-chapter="graph-basics"[\s\S]*?<b>0<\/b><span>\/ 43/)
})

test('集合与关系完成三项初测为 3/181，存在未解决错误显示红色', () => {
  const html = chapterProgress(db,buildProfile(initialRecords))
  assert.match(html,/已完成 3 项初测/)
  assert.match(html,/data-chapter="relations" data-status="weak"/)
  assert.match(html,/aria-label="集合与关系学习进度，重点突破"/)
  assert.match(html,/aria-valuenow="1.7"/)
  assert.match(html,/data-chapter="relations"[\s\S]*?<b>3<\/b><span>\/ 181/)
  assert.equal((html.match(/class="profile-track weak"/g) ?? []).length,1)
})

test('灰黄红绿分别对应未测、待巩固、重点突破和独立通过', () => {
  assert.match(chapterProgress(db,buildProfile([])),/data-chapter="relations" data-status="untested"/)
  assert.match(chapterProgress(db,buildProfile([correct('symmetry','initial')])),
    /data-chapter="relations" data-status="consolidate"/)
  assert.match(chapterProgress(db,buildProfile([incorrect('antisymmetry')])),
    /data-chapter="relations" data-status="weak"/)

  const mastered = buildProfile([
    correct('symmetry','initial'),correct('symmetry','variant'),correct('symmetry','retest')
  ])
  const html = chapterProgress(db,mastered)
  assert.match(html,/data-chapter="relations" data-status="passed"/)
  assert.match(html,/aria-label="集合与关系学习进度，独立通过"/)
  assert.match(html,/data-chapter="relations"[\s\S]*?<b>1<\/b><span>\/ 181/)
})

test('章节列表默认三项，需要时可渲染全部九章', () => {
  const profile = buildProfile([])
  assert.equal((chapterProgress(db,profile,3).match(/class="profile-topic"/g) ?? []).length,3)
  assert.equal((chapterProgress(db,profile,9).match(/class="profile-topic"/g) ?? []).length,9)
})

test('下方说明表与产品状态设计一致', () => {
  const html = chapterProgressGuide()
  assert.equal((html.match(/class="status-guide-row"/g) ?? []).length,4)
  for (const text of ['独立通过','绿色','独立复测正确','待巩固','黄色','初测正确或提示后正确',
    '重点突破','红色','当前存在尚未解决的错误','尚未测试','灰色','无有效作答记录']) {
    assert.match(html,new RegExp(text))
  }
  assert.doesNotMatch(html,/已完成初测的知识点/)
})
