import test from 'node:test'
import assert from 'node:assert/strict'
import { read } from '../scripts/data.mjs'
import { advance } from '#app/core/practice'
import { RETEST_DELAY } from '#app/core/attempts'

const load = name => JSON.parse(read('data/practice'+name+'.json'))
const items = load(''), refs = load('-reference')
const find = id => [...items,...refs].find(x => Number(x.id.slice(2,7))===id)
const count = (rows,predicate) => rows.filter(predicate).length

test('复核版题量、题族、考纲和优先试练范围一致，参考题单列', () => {
  const codes = load('-coverage'), families = load('-families')
  const ids = new Set([...items,...refs].map(x=>x.id))
  assert.equal(ids.size,666)
  assert.equal(refs.length,68)
  assert.ok(refs.every(x=>x.answer.mode==='reference'&&x.answer.value&&x.answer.explanation&&!x.trial))
  assert.equal(count(items,x=>x.trial),243)
  assert.equal(count(items,x=>x.trial&&x.type==='判断推理'),0)
  assert.equal(count(families,f=>f.kind==='相同任务'),27)
  assert.equal(count(families,f=>f.kind==='变式'),72)
  assert.ok(families.every(f=>f.ids.every(id=>ids.has(id))))
  assert.equal(codes.length,72)
  assert.equal(count(codes,c=>!c.A&&!c.B),19)
  for (const c of codes) {
    const matches = x=>x.syllabusId===c.id
    assert.equal(count(items,matches),c.A)
    assert.equal(count(refs,matches),c.B)
    assert.equal(count(items,x=>matches(x)&&x.trial),c.trial)
  }
  for (const x of items) {
    if (x.previousId) assert.equal(x.id,x.previousId+'-r3')
    if (x.reviewedId) assert.equal(x.previousId || x.id,x.reviewedId+'-r2')
    assert.equal(new Set(x.hints.map(h=>h.text)).size,4)
    if (x.answer.mode==='integers') assert.notEqual(x.hints[2].text,x.feedback.fallback,x.id)
  }
})

test('判断推理不照抄理由，防止按字符长度盲选的命中率再超过四成', () => {
  const rows = items.filter(x=>x.type==='判断推理')
  assert.equal(rows.length,188)
  for (const x of rows) {
    const answer = x.options.find(o=>o.id===x.answer.value)
    assert.equal(new Set(x.options.map(o=>o.text)).size,3)
    assert.ok(!x.solution.includes(answer.text.slice(2)),x.id)
  }
  for (const [direction,position] of [[-1,0],[1,0],[1,1]]) {
    const hits = count(rows,x=>{
      const sorted = [...x.options].sort((a,b)=>direction*([...a.text].length-[...b.text].length))
      return sorted[position].id===x.answer.value
    })
    assert.ok(hits<=rows.length*0.4,'按长度命中 '+hits)
  }
})

test('独立枚举首发、物质组合、禁串、值班与整除偏序，验算递推和关系复合', () => {
  const range = n=>Array.from({length:n},(_,i)=>i)
  const answer = (id,value)=>assert.equal(find(id).answer.value,String(value))
  const masks = k=>range(2**k).map(i=>range(k).map(j=>!!(i&(1<<j))))
  answer(205,count(masks(5),([a,b,c,d,e])=>(!a||b||c)&&(!b||!d&&!e)&&a!==e&&(!e||c&&d)))
  answer(217,count(masks(4),([a,b,c,d])=>(!a||!b)&&(!c||b||d)&&a===d))
  answer(167,(60-8)-(25+26+26)+(11+9+8))
  answer(337,Math.max(...range(11).flatMap(a=>range(11-a).map(b=>a*b+(10-a-b)*(a+b)))))
  answer(570,14-2)
  answer(55,4+1)
  answer(384,(5*4/2)**5)
  function perm(s,re,p='') {
    if (!s) return Number(!re.test(p))
    return [...s].reduce((total,c)=>total+perm(s.replace(c,''),re,p+c),0)
  }
  answer(315,perm('abcd',/ac|bd/))
  answer(408,perm('abcdef',/abc|ef/))
  function shifts(distinct,p='') {
    if (p.length===6) return 1
    return [...'ABCDEF'].reduce((s,c,i)=>s+(distinct&&p.includes(c)||i===p.length&&i<3?0:shifts(distinct,p+c)),0)
  }
  answer(373,shifts(true))
  assert.match(find(373).stem,/每人恰好值班一天/)
  assert.equal(shifts(false),27000)
  assert.match(find(373).editorNote,/27000/)
  const set = range(11).map(i=>i+2)
  const subsets = masks(11).map(m=>set.filter((x,i)=>m[i]))
  function longest(comparable) {
    const ok=subsets.filter(t=>t.every((x,i)=>t.slice(i+1).every(y=>(y%x===0)===comparable)))
    const size=Math.max(...ok.map(t=>t.length))
    return [size,count(ok,t=>t.length===size)]
  }
  const extreme = factor=>'{'+set.filter(x=>!set.some(y=>y!==x&&factor(x,y)===0)).join(',')+'}'
  answer(406,[...longest(true),extreme((x,y)=>y%x),extreme((x,y)=>x%y),'不存在','不存在',...longest(false)].join('、'))
  let v=5
  for(let i=1;i<=4;i++) v=2*v-7
  assert.ok(find(409).answer.value.startsWith('a₄='+String(v).replace('-','−')))
  assert.match(find(409).answer.explanation,/b₀=5−7=−2/)
  const r=['aa','ab','bc'],s=['ab','bc','cd','db']
  const compose=(a,b)=>'{'+a.flatMap(([x,y])=>b.filter(([u])=>u===y).map(([,v])=>'('+x+','+v+')')).sort().join(',')+'}'
  answer(345,'R₂²='+compose(s,s)+'，R₂∘R₁='+compose(r,s))
  assert.ok(find(345).editorNote.includes(compose(s,r)))
})

test('独立首答、提示后作答、即时订正、延迟复测分开统计，跳过不计尝试', () => {
  const q=find(130)
  let r
  const act=(action,t,input)=>{r=advance(q,r,{revision:r?.revision??0,action,input},t)}
  act('submit',0,'800')
  act('retry',1)
  act('submit',2,'657')
  act('retry',3)
  act('hint',RETEST_DELAY+2)
  act('submit',RETEST_DELAY+3,'657')
  act('retry',RETEST_DELAY+4)
  act('submit',2*RETEST_DELAY+3,'657')
  assert.deepEqual(Object.keys(r.phases),['independent','repair','assisted','retest'])
  assert.equal(r.phases.assisted.level,1)
  assert.equal(r.phases.independent.correct,0)
  assert.equal(r.phases.retest.correct,1)
  assert.equal(r.first.score,0)
  act('retry',2*RETEST_DELAY+4)
  act('skip',2*RETEST_DELAY+5)
  assert.equal(r.phases.repair.attempts,1)
})
