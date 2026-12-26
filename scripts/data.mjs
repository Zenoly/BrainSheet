import { readFileSync } from 'node:fs'
import { createCatalog } from '#app/content/catalog'

export const root = new URL('../',import.meta.url)
export const read = path => readFileSync(new URL(path,root),'utf8').replace(/\r\n/g,'\n')
const json = name => JSON.parse(read('data/' + name + '.json'))

export function loadData() {
  const base = json('catalog')
  const topics = base.chapters.flatMap(ch => {
    if (!/^[a-z][a-z0-9-]*$/.test(ch.id)) throw new Error('非法章节编号')
    const rows = json('knowledge/' + ch.id)
    if (rows.some(t => t.chapter !== ch.id)) throw new Error(ch.id + ' 文件和章节不一致')
    return rows
  })
  const data = { ...base, topics, properties:json('properties'), pairs:json('pairs'), frequency:json('exams/frequency') }
  createCatalog(data)
  return data
}
