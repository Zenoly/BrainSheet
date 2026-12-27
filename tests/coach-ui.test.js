import test from 'node:test'
import assert from 'node:assert/strict'
import { chapterProgress, chapterProgressGuide } from '#app/components/profile'
import { read } from '../scripts/data.mjs'

const questions = JSON.parse(read('data/practice.json'))
const path = id => questions.filter(q => q.pathId === id)
const stage = (id,name) => path(id).find(q => q.stage === name)
const attempt = (right,extra = {}) => ({
  first:{ submittedAt:1000, right, level:0, score:right ? 100 : 0 },
  lastSubmittedAt:1000, due:extra.due ?? null, result:{ right }, ...extra
})

const initial = (right = true,extra) => ({ [stage('path-QB00021','initial').id]:attempt(right,extra) })
const progress = records => ({ questions, records })

test('九章按题库真实总量展示，未测试均为灰色', () => {
  const html = chapterProgress(progress({}))
  assert.equal((html.match(/class="profile-topic"/g) ?? []).length,9)
  assert.equal((html.match(/data-status="untested"/g) ?? []).length,9)
  assert.match(html,/已完成 0 项初测/)
  assert.match(html,/共 522 项/)
  for (const title of ['图论基础','代数系统','命题逻辑','集合与关系','树与平面图','排列组合','谓词逻辑','母函数与递推','容斥与计数']) {
    assert.match(html,new RegExp(title))
  }
  assert.match(html,/data-chapter="relations"[\s\S]*?<b>0<\/b><span>\/ 93/)
  assert.match(html,/data-chapter="graph-basics"[\s\S]*?<b>0<\/b><span>\/ 35/)
})

test('完成一段初测只计一项，正确的初测显示待巩固', () => {
  const html = chapterProgress(progress(initial()))
  assert.match(html,/已完成 1 项初测/)
  assert.match(html,/data-chapter="relations" data-status="consolidate"/)
  assert.match(html,/aria-label="集合与关系学习进度，待巩固"/)
  assert.match(html,/aria-valuenow="1.1"/)
  assert.match(html,/data-chapter="relations"[\s\S]*?<b>1<\/b><span>\/ 93/)
})

test('路径的变式与复测不重复增加初测进度', () => {
  const records = {
    ...initial(),
    [stage('path-QB00021','variant').id]:attempt(true),
    [stage('path-QB00021','retest').id]:attempt(true)
  }
  assert.match(chapterProgress(progress(records)),/已完成 1 项初测/)
})

test('存在未解决错误显示红色，独立复测正确显示绿色', () => {
  assert.match(chapterProgress(progress(initial(false,{ due:2000 }))),
    /data-chapter="relations" data-status="weak"/)
  const passed = {
    ...initial(),
    [stage('path-QB00021','retest').id]:attempt(true,{
      lastSubmittedAt:3000, phases:{ retest:{ attempts:1, correct:1, level:0, submittedAt:3000 } }
    })
  }
  const html = chapterProgress(progress(passed))
  assert.match(html,/data-chapter="relations" data-status="passed"/)
  assert.match(html,/aria-label="集合与关系学习进度，独立通过"/)
})

test('章节列表默认三项，需要时可渲染全部九章', () => {
  const data = progress({})
  assert.equal((chapterProgress(data,3).match(/class="profile-topic"/g) ?? []).length,3)
  assert.equal((chapterProgress(data,9).match(/class="profile-topic"/g) ?? []).length,9)
})

test('下方说明表按类型、状态和颜色三列展示，不再重复判定条件', () => {
  const html = chapterProgressGuide()
  assert.equal((html.match(/class="status-guide-row"/g) ?? []).length,4)
  assert.match(html,/<span>类型<\/span><span>状态<\/span><span>颜色<\/span>/)
  for (const text of ['复测题','初测、变式题','答错的题','未作答的题',
    '独立通过','绿色','待巩固','黄色','重点突破','红色','尚未测试','灰色']) {
    assert.match(html,new RegExp(text))
  }
  assert.doesNotMatch(html,/判定条件|独立复测正确|无有效作答记录/)
})

test('判定条件移入标题旁的悬浮提示', () => {
  const shell = read('src/components/shell.html')
  assert.match(shell,/<button id="guide-hint"[^>]*aria-describedby="guide-tip">!<\/button>/)
  const tip = shell.match(/<span id="guide-tip" role="tooltip">([\s\S]*?)<\/span><\/span>/)?.[1] ?? ''
  for (const text of ['独立复测正确','初测正确或提示后正确','当前存在尚未解决的错误','无有效作答记录']) {
    assert.match(tip,new RegExp(text))
  }
})
