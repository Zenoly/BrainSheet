// 复现第二轮报告的分章留出法。只取理由中的汉字，训练折内拟合 TF-IDF。
// 逻辑回归的截距和各权重均使用 L2 正则，C=1。该分数衡量题库线索，不是学员正确率。
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

function reason(text) {
  const chars=text.slice(2).replace(/[^一-鿿]/g,'')
  const counts=new Map()
  for(let i=0;i<chars.length;i++) for(const token of [chars[i],i?chars.slice(i-1,i+1):null])
    if(token) counts.set(token,1+(counts.get(token)||0))
  return counts
}

function fit(train) {
  const vocab=new Map()
  for(const {terms} of train) for(const key of terms.keys()) {
    if(!vocab.has(key)) vocab.set(key,{index:vocab.size+1,df:0})
    vocab.get(key).df++
  }
  function encode(terms) {
    const x=[]
    let norm=0
    for(const [key,n] of terms) {
      const entry=vocab.get(key)
      if(!entry) continue
      const v=n*(1+Math.log((train.length+1)/(entry.df+1)))
      x.push([entry.index,v])
      norm+=v*v
    }
    for(const pair of x) pair[1]/=Math.sqrt(norm)
    x.push([0,1])
    return x
  }
  const samples=train.map(t=>({x:encode(t.terms),y:t.right?1:0}))
  const w=new Float64Array(vocab.size+1)
  const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0)
  const score=(x,u)=>x.reduce((s,[i,v])=>s+v*u[i],0)
  // 共轭梯度方向配合一维牛顿迭代，求凸损失最小值。
  let direction=w.slice(),last=0
  for(let step=0;step<60;step++) {
    const g=w.slice()
    for(const row of samples) {
      row.z=score(row.x,w)
      const d=1/(1+Math.exp(-row.z))-row.y
      for(const [i,v] of row.x) g[i]+=d*v
    }
    const norm=dot(g,g)
    if(norm<1e-12) break
    const beta=last ? norm/last : 0
    last=norm
    direction=g.map((v,i)=>-v+beta*direction[i])
    const base=dot(direction,w), penalty=dot(direction,direction)
    for(const t of samples) t.delta=score(t.x,direction)
    let rate=0
    for(let i=0;i<12;i++) {
      let slope=base+rate*penalty, curvature=penalty
      for(const t of samples) {
        const prob=1/(1+Math.exp(-t.z-rate*t.delta))
        slope+=(prob-t.y)*t.delta
        curvature+=prob*(1-prob)*t.delta*t.delta
      }
      if(Math.abs(slope)<1e-11) break
      rate-=slope/curvature
    }
    for(let i=0;i<w.length;i++) w[i]+=rate*direction[i]
  }
  return t=>score(encode(t.terms),w)
}

export function audit(bank) {
  const groups=bank.filter(q=>q.type==='判断推理').map(q=>q.options.map(o=>({
    terms:reason(o.text),right:o.id===q.answer.value,fold:q.syllabusId.slice(0,2),
    punct:/[，、]/.test(o.text),size:[...o.text].length
  })))
  const results={count:groups.length,onlyPunctuation:0,punctuationHit:0,modelHit:0,longest:0,shortest:0,median:0}
  for(const fold of new Set(groups.map(g=>g[0].fold))) {
    const predict=fit(groups.flat().filter(t=>t.fold!==fold))
    for(const group of groups.filter(g=>g[0].fold===fold)) {
      const marked=group.filter(t=>t.punct)
      if(marked.length===1) {
        results.onlyPunctuation++
        results.punctuationHit+=Number(marked[0].right)
      }
      const sorted=[...group].sort((a,b)=>a.size-b.size)
      results.shortest+=Number(sorted[0].right)
      results.median+=Number(sorted[1].right)
      results.longest+=Number([...group].sort((a,b)=>b.size-a.size)[0].right)
      const scores=group.map(predict)
      results.modelHit+=Number(group[scores.indexOf(Math.max(...scores))].right)
    }
  }
  return results
}

if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url)
  console.log(audit(JSON.parse(readFileSync(process.argv[2]||'data/practice.json','utf8'))))
