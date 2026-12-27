import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createSkillEngine, normalizeSkillManifest } from '#app/ai/skills'
import { buildPage } from '../scripts/build.mjs'

const baseline = JSON.parse(readFileSync(new URL('../data/skills.json', import.meta.url), 'utf8'))

test('基线清单包含单题逐级提示与举一反三 Skill', () => {
  const manifest = normalizeSkillManifest(baseline)
  const skill = manifest.skills.find(item => item.id === 'single-question-progressive-hint')
  assert.ok(skill, '缺少 single-question-progressive-hint Skill')
  assert.equal(skill.name, '单题逐级提示与举一反三')
  for (const phrase of [
    'P1 · 条件提醒',
    'P2 · 方法',
    'P3 · 关键步骤',
    'P4 · 完整解析',
    '举一反三',
    '自编/模拟练习',
    '每次只输出当前请求的那一级',
    '不对残缺的关系或条件输出真假判断',
    '不得编造',
    '正确答案',
    '标准解析',
    'P1 → P2 → P3 → P4 → 举一反三',
    '不得冒充真题',
    '教材页码'
  ]) {
    assert.ok(skill.instructions.includes(phrase), '技能说明缺少：' + phrase)
  }
  assert.match(skill.instructions, /P1 只提醒条件/)
  assert.match(skill.instructions, /P4 后提供 1～2 道自编同类例题/)
  assert.match(skill.instructions, /题目信息残缺/)
  assert.ok(skill.instructions.length <= 24000, '技能说明超出单技能长度限制')
  const total = manifest.skills.reduce((sum, item) => sum + item.instructions.length, 0)
  assert.ok(total <= 120000, '全部技能说明超出总长度限制')
})

test('逐级提示 Skill 随离线构建嵌入并在离线回退时注入系统提示词', async () => {
  const html = buildPage()
  const match = html.match(/<script type="application\/json" id="skills-baseline">([^<]+)<\/script>/)
  assert.ok(match, '离线页缺少 skills-baseline 嵌入数据')
  const embedded = JSON.parse(match[1])
  const embeddedSkill = embedded.skills.find(item => item.id === 'single-question-progressive-hint')
  assert.ok(embeddedSkill, '离线页未嵌入逐级提示 Skill')
  assert.match(embeddedSkill.instructions, /P1 · 条件提醒/)

  const engine = createSkillEngine({
    cdnUrl: 'https://cdn.test/skills.json',
    fallback: baseline,
    fetchImpl: async () => { throw new Error('offline') }
  })
  const state = await engine.load()
  assert.equal(state.source, 'fallback')
  const prompt = engine.getSystemPrompt()
  assert.match(prompt, /single-question-progressive-hint/)
  assert.match(prompt, /单题逐级提示与举一反三/)
  assert.match(prompt, /P4 · 完整解析/)
})
