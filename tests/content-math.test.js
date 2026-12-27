import test from 'node:test'
import assert from 'node:assert/strict'
import { read } from '../scripts/data.mjs'

const load = path => JSON.parse(read('data/'+path+'.json'))
const answers = new Map([...load('practice'),...load('practice-reference')].map(q=>[Number(q.id.slice(2,7)),q.answer.value]))
const cards = new Map(load('knowledge/syllabus').filter(t=>t.selfCheck).map(t=>[t.code,t.selfCheck.value]))
const check = (id,value) => assert.equal(answers.get(id),String(value),'QB'+id)
const range = n => Array.from({length:n},(_,i)=>i)
function permutations(s) {
  if (!s.length) return ['']
  return [...s].flatMap(ch=>permutations(s.replace(ch,'')).map(rest=>ch+rest))
}
function words(symbols,n) {
  if (!n) return ['']
  return words(symbols,n-1).flatMap(prefix=>[...symbols].map(ch=>prefix+ch))
}

test('重点复核：布尔赋值、三部图上界、禁串、错排与值班逐项枚举',()=>{
  const vectors = n=>words('01',n).map(s=>[...s].map(Number))
  check(205,vectors(5).filter(([a,b,c,d,e])=>(!a||b||c)&&(!b||(!d&&!e))&&a!==e&&(!e||(c&&d))).length)
  check(217,vectors(4).filter(([a,b,c,d])=>(!a||!b)&&(!c||b||d)&&a===d).length)
  check(337,Math.max(...range(11).flatMap(a=>range(11-a).map(b=>a*b+(a+b)*(10-a-b)))))
  check(315,permutations('abcd').filter(s=>!s.includes('ac')&&!s.includes('bd')).length)
  check(408,permutations('abcdef').filter(s=>!s.includes('abc')&&!s.includes('ef')).length)
  check(749,permutations('abcdefg').filter(s=>!s.includes('abc')&&!s.includes('ef')).length)
  check(373,permutations('ABCDEF').filter(s=>s[0]!=='A'&&s[1]!=='B'&&s[2]!=='C').length)
  const ways=permutations('01234')
  const wrong=ways.filter(s=>[...s].every((v,i)=>Number(v)!==i)).length
  check(360,wrong+'；'+(ways.length-wrong)/4+'/'+ways.length/4)
  check(384,vectors(5).filter(bits=>bits.reduce((a,b)=>a+b,0)===2).length**5)
  check(570,14-2)
  check(167,60-8-25-26-26+11+9+8)
})

test('重点复核：整除偏序的 2048 个子集与八空顺序',()=>{
  const values=range(11).map(i=>i+2)
  const subsets=range(1<<values.length).map(mask=>values.filter((_,i)=>mask>>i&1))
  function longest(chain) {
    const sizes=subsets.filter(a=>a.every((x,i)=>a.slice(i+1).every(y=>(y%x===0)===chain))).map(a=>a.length)
    const max=Math.max(...sizes)
    return [max,sizes.filter(n=>n===max).length]
  }
  const extreme = pred=>values.filter(x=>values.every(y=>x===y||pred(x,y)))
  const top=extreme((x,y)=>y%x!==0),bottom=extreme((x,y)=>x%y!==0)
  check(406,[...longest(true),'{'+top+'}','{'+bottom+'}',top.length===1?top[0]:'不存在',
    bottom.length===1?bottom[0]:'不存在',...longest(false)].join('、'))
})

test('重点复核：母函数用卷积计算，多项式展开用逐项乘法',()=>{
  const coeff=(a,b,n)=>range(n+1).reduce((sum,i)=>sum+(a[i]||0)*(b[n-i]||0),0)
  const multiply=(a,b)=>range(15).map(n=>coeff(a,b,n))
  const p=[1,1,1,1],r=range(15).map(i=>Number(i>=2))
  check(335,[p,p,r,r,r].reduce(multiply)[14])
  const ternary=range(5).map(i=>3**i)
  check(357,coeff(ternary,ternary,4))
  check(416,coeff(ternary,ternary,3))
  const terms=words('xyz',4).filter(s=>[...s].sort().join('')==='xxyz')
  check(417,String(terms.length*3*3*(-5)*8).replace('-','−'))
  for(let n=1;n<=6;n++) {
    const count=(s,c)=>s.split(c).length-1
    const strings=words('2468',n).filter(s=>!(count(s,'2')%2)&&count(s,'4')%2&&s.includes('6'))
    assert.equal(strings.length,(4**n-3**n+(-1)**n)/4)
  }
  assert.match(answers.get(361),/4ⁿ−3ⁿ\+\(−1\)ⁿ/)
})

test('自查题复核：字典序、整数拆分、括号序列、旋转着色和无标号图',()=>{
  function verify(code,value) { assert.equal(cards.get(code),String(value),code) }
  const perms=permutations('1234').sort()
  verify('07-04',perms[perms.indexOf('2413')+1])
  const triples=words('123456',3).filter(s=>s[0]<s[1]&&s[1]<s[2])
  verify('07-05',triples[triples.indexOf('146')+1])
  verify('08-05',range(4).map(i=>[4,2,1].filter(n=>n>i).length).join('+'))
  verify('08-03',range(6).flatMap(n=>words('12',n)).filter(s=>[...s].reduce((a,b)=>a+Number(b),0)===5).length)
  verify('08-10',words('()',6).filter(s=>{
    let balance=0
    for(const ch of s) if ((balance+=ch==='('?1:-1)<0) return false
    return balance===0
  }).length)
  verify('06-09',range(8).filter(x=>range(8).some(y=>x*y%8===1)).length)
  verify('09-03',30-2*12+3*2)
  verify('09-04',12-2*(5-2)-2)
  const necklaces=a=>new Set(a.map(s=>range(s.length).map(i=>s.slice(i)+s.slice(0,i)).sort()[0])).size
  verify('10-01',necklaces(words('abc',2)))
  verify('10-02',necklaces(words('ab',4)))
  verify('10-03',necklaces(words('ab',4).filter(s=>s.split('a').length===3)))
  const edges=words('0123',2).filter(s=>s[0]<s[1])
  const graphs=edges.flatMap(a=>edges.filter(b=>b>a).map(b=>[a,b]))
  const labels=permutations('0123')
  verify('10-04',new Set(graphs.map(g=>labels.map(p=>g.map(e=>[p[e[0]],p[e[1]]].sort().join('')).sort().join(',')).sort()[0])).size)
})
