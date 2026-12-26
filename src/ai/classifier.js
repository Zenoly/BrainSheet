import { samples } from '#app/ai/samples'

// 使用单字和相邻双字作为特征，五类等先验，多项式朴素贝叶斯。
const intents = ['example', 'pitfall', 'method', 'compare', 'definition']
function tokens(s) {
  const text = s.replace(/[^\u4e00-\u9fa5a-z]/gi, '')
  return [...text, ...Array.from(text.slice(1), (_,i) => text.slice(i,i+2))]
}

const vocabulary = new Set()
const models = samples.map(group => {
  const counts = new Map()
  let total = 0
  for (const phrase of group) {
    for (const token of tokens(phrase)) {
      vocabulary.add(token)
      counts.set(token, (counts.get(token) ?? 0) + 1)
      total++
    }
  }
  return { counts, total }
})

export function classify(input) {
  const features = tokens(input).filter(w => vocabulary.has(w))
  if (!features.some(w => w.length === 2)) return 'unknown'
  const scores = models.map(({ counts, total }) => features.reduce((score, w) =>
    score + Math.log(((counts.get(w) ?? 0) + 0.35) / (total + 0.35 * vocabulary.size)), 0))
  return intents[scores.indexOf(Math.max(...scores))]
}
