import { readFileSync } from 'node:fs'
import { createCatalog } from '#app/content/catalog'

export const root = new URL('../',import.meta.url)
export const read = path => readFileSync(new URL(path,root),'utf8').replace(/\r\n/g,'\n')
const json = name => JSON.parse(read('data/' + name + '.json'))

function validateExercises(exercises, topics) {
  if (!Array.isArray(exercises) || !exercises.length) throw new Error('练习题库不能为空')
  const ids = new Set()
  const stages = new Set()
  const text = value => typeof value === 'string' && value.trim()
  for (const q of exercises) {
    const check = (valid,field) => {
      if (!valid) throw new Error('练习题校验失败：' + q?.id + ' ' + field)
    }
    check(typeof q?.id === 'string' && /^[a-z][a-z0-9-]*$/.test(q.id) && !ids.has(q.id),'id')
    ids.add(q.id)
    check(topics.some(t => t.id === q.topicId && t.check),'topicId')
    const key = q.topicId + '/' + q.stage
    check(['initial','variant','retest'].includes(q.stage) && !stages.has(key),'stage')
    stages.add(key)
    check(text(q.relation),'relation')
    check(text(q.solution),'solution')
    check(Array.isArray(q.hints) && q.hints.length === (q.stage === 'variant' ? 4 : 0) &&
      q.hints.every(text),'hints')
    check(Array.isArray(q.options) && q.options.length === 3,'options')
    const options = new Set()
    for (const o of q.options) {
      check(text(o?.id) && o.id !== 'skip' && !options.has(o.id),'options.id')
      check(text(o.text) && (o.id === q.correctOptionId || text(o.feedback)),'options.text/feedback')
      options.add(o.id)
    }
    check(options.has(q.correctOptionId),'correctOptionId')
  }
}

export function loadData(exercises = json('exercises')) {
  const base = json('catalog')
  const topics = base.chapters.flatMap(ch => {
    if (!/^[a-z][a-z0-9-]*$/.test(ch.id)) throw new Error('非法章节编号')
    const rows = json('knowledge/' + ch.id)
    if (rows.some(t => t.chapter !== ch.id)) throw new Error(ch.id + ' 文件和章节不一致')
    return rows
  })
  // null 用于现行考纲站点，三阶段旧题只在兼容性测试中使用。
  if (exercises === null) exercises = []
  else validateExercises(exercises,topics)
  const sections = new Map(json('syllabus').map(t=>[t.id,t.section]))
  const data = { ...base, topics, exercises, properties:json('properties'), pairs:json('pairs'), frequency:json('exams/frequency'),
    syllabusCards:json('knowledge/syllabus').map(t=>({...t,section:sections.get(t.id)})), comparisons:json('knowledge-map').comparisons,
    paths:json('training-paths'), misconceptions:json('misconceptions'),
    references:json('practice-reference').map(q=>{
      if (!q.figure) return q
      if (!/^figures\/QB\d{5}\.svg$/.test(q.figure)) throw Error('参考图路径错误')
      return {...q,figure:'data:image/svg+xml;base64,'+Buffer.from(read('data/'+q.figure)).toString('base64')}
    }) }
  createCatalog(data)
  return data
}
