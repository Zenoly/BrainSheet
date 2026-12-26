import test from 'node:test'
import assert from 'node:assert/strict'
import { read } from '../scripts/data.mjs'
import { buildPage } from '../scripts/build.mjs'
import { createSubjectModel, renderSubjectMenu } from '#app/core/subjects'
import * as subjectModule from '#app/core/subjects'

const data = JSON.parse(read('data/subjects.json'))

test('学科清单合并离散与组合数学，覆盖数学基础与专业知识五门', () => {
  const model = createSubjectModel(data)
  assert.equal(model.defaultId,'discrete-math')
  assert.equal(model.list.length,6)
  assert.deepEqual(model.groups.map(g => g.id),['math','professional'])
  assert.equal(model.list.filter(s => s.group === 'math').length,1)
  assert.equal(model.list.filter(s => s.group === 'professional').length,5)
  assert.equal(model.get('discrete-math').name,'离散与组合数学')
  assert.equal(model.get('discrete-math').status,'ready')
  assert.equal(model.byId.has('combinatorics'),false)
  assert.equal(model.list.filter(s => s.status === 'ready').length,1)
  assert.equal(model.get('unknown').id,'discrete-math')
})

test('学科下拉菜单按课程分组，仅展示清单与上线状态', () => {
  const model = createSubjectModel(data)
  const html = renderSubjectMenu(model,'discrete-math')
  assert.match(html,/切换学科/)
  assert.match(html,/数学基础课程/)
  assert.match(html,/40 分必答/)
  assert.match(html,/离散与组合数学/)
  assert.match(html,/专业知识课程/)
  assert.match(html,/五门任选两门，各 30 分/)
  assert.match(html,/aria-checked="true" class="subject-option on" data-subject="discrete-math"/)
  assert.deepEqual([...html.matchAll(/data-subject="([^"]+)"/g)].map(m => m[1]),
    ['discrete-math','computer-architecture','computer-network','software-engineering','ai-principles','computer-graphics'])
  assert.equal([...html.matchAll(/已上线/g)].length,1)
  assert.equal([...html.matchAll(/待补充/g)].length,5)
  assert.equal(subjectModule.renderSubjectView,undefined)
})

test('构建页面内嵌学科清单与下拉框，已移除占位切换视图', () => {
  const page = buildPage()
  const html = read('src/components/shell.html')
  assert.match(page,/<script type="application\/json" id="subjects">\{/)
  assert.match(page,/\.subject-menu/)
  assert.doesNotMatch(page,/subject-view|subject-banner|subject-grid/)
  assert.match(html,/id="subject-btn"[^>]*aria-haspopup="menu"/)
  assert.match(html,/id="subject-name">离散与组合数学</)
  assert.match(html,/id="subject-menu"[^>]*role="menu" hidden>/)
  assert.doesNotMatch(html,/id="subject-view"/)
  const nav = html.match(/<nav[^>]*>([\s\S]*?)<\/nav>/)[1]
  assert.deepEqual([...nav.matchAll(/data-mode="([^"]+)"/g)].map(m => m[1]),['board','pairs','recite'])
})
