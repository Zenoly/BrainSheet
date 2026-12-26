import { vertices } from '#app/content/catalog'
import { bookmark } from '#app/components/cards'
import { escapeHtml as esc } from '#app/components/html'
import { icon } from '#app/components/icons'

const points = { 1:[48,97], 2:[120,49], 3:[192,97] }
const loops = { 1:235, 2:0, 3:125 }

function edge(from, to, paired) {
  const [x,y] = points[from]
  if (from === to) {
    return `<g transform="translate(${x} ${y}) rotate(${loops[from]})">
      <path d="M-9 -14 C-31 -48 31 -48 9 -14 M8 -22 L9 -14 L17 -17"/></g>`
  }
  const [u,v] = points[to]
  const angle = Math.atan2(v-y,u-x)*180/Math.PI
  const end = Math.hypot(u-x,v-y)-18
  return `<g transform="translate(${x} ${y}) rotate(${angle}) translate(0 ${paired ? -6 : 0})">
    <path d="M17 0 H${end} m-7 -4 7 4 -7 4"/></g>`
}

function graph(edges, small = false) {
  const arrows = edges.map(([a,b]) => edge(a,b,edges.some(([x,y]) => x===b && y===a)))
  const nodes = vertices.map(n => {
    const [x,y] = points[n]
    return `<circle cx="${x}" cy="${y}" r="16"/><text x="${x}" y="${y+6}">${n}</text>`
  })
  const label = edges.map(([a,b]) => a+' 指向 '+b).join('，')
  return `<svg class="relation-graph" viewBox="0 0 240 136" ${small ? 'aria-hidden="true"' :
    'role="img" aria-label="关系图，'+label+'"'}>
    ${arrows.join('')}${nodes.join('')}</svg>`
}

function matrix(edges) {
  const heading = vertices.map(n => '<th scope="col">'+n+'</th>').join('')
  const rows = vertices.map(i => {
    const cells = vertices.map(j => edges.some(([a,b]) => a===i && b===j)
      ? '<td class="one">1</td>' : '<td>0</td>')
    return `<tr><th scope="row">${i}</th>${cells.join('')}</tr>`
  })
  return `<table aria-label="关系矩阵，行是起点，列是终点">
    <thead><tr><th></th>${heading}</tr></thead><tbody>${rows.join('')}</tbody></table>`
}

function comparisonMatrix(edges) {
  return '<span class="mini-matrix" aria-hidden="true">' + vertices.flatMap(i =>
    vertices.map(j => edges.some(([a,b])=>a===i && b===j)
      ? '<span class="one">1</span>' : '<span>0</span>')).join('') + '</span>'
}

export function summaryMenu(groups) {
  return `<div class="summary-menu">
    <h2>${icon('layers',20)}综合归纳</h2>
    ${groups.map(g=>`<button data-summary="${g.id}">${esc(g.title)}${icon('arrow',16)}</button>`).join('')}
  </div>`
}

export function savedSummary(group,saved) {
  return `<article class="tile">
    <div class="top"><span class="ch">${icon('layers')}综合归纳</span>${bookmark(group,saved)}</div>
    <h3><button data-summary="${group.id}">${esc(group.title)}</button></h3>
    <p>${esc(group.tip)}</p>
    <div class="bottom"><button data-ai="${group.id}">${icon('ai',17)}AI 解析</button>
      <button data-summary="${group.id}">查看对比</button></div>
  </article>`
}

export function summaryCard(db,group,saved) {
  const columns = group.members.map(id => {
    const t = db.byId.get(id)
    const p = db.examples.get(id)
    return `<button class="topic-column" data-open="${id}" aria-haspopup="dialog">
      <strong>${esc(t.title)}${icon('arrow',15)}</strong>
      <span>${esc(t.definition)}</span>
      <span class="formula">${esc(t.formula)}</span>
      <span>${graph(p.positive.edges,true)}</span>
      <span>${comparisonMatrix(p.positive.edges)}</span>
      <span>${esc(p.graphRule)}</span>
      <span>${esc(p.matrixRule)}</span>
    </button>`
  })
  return `<div class="summary-bar">
      <button id="back-to-chapter" data-back>${icon('back')}返回章节知识卡</button>
      <button data-ai="${group.id}">${icon('ai')}AI 解析</button>
      ${bookmark(group,saved)}
    </div>
    <article class="panel summary">
      <div class="summary-heading">
        <h1>${icon('layers',22)}${esc(group.title)}</h1>
        <small>${columns.length > 2 ? '<span class="swipe-tip">横滑对比，</span>' : ''}点任一列看详情</small>
      </div>
      <div class="comparison-scroll">
        <div class="comparison" style="--columns:${columns.length}">
          <div class="row-names">
            <strong>对比项</strong><span>定义</span><span>公式</span><span>关系图</span>
            <span>关系矩阵</span><span>图上判断</span><span>矩阵判断</span>
          </div>
          ${columns.join('')}
        </div>
      </div>
      <div class="study-note">图和矩阵均为正例，底集合 A = {1, 2, 3}，矩阵按 1、2、3 排列。</div>
      <div class="hint memory"><strong>${icon('logic')}记忆规律</strong>${esc(group.tip)}</div>
    </article>`
}

// 正反例只改变当前详情中的图、矩阵和结论，归纳卡始终保留各自的正例。
export function exampleView(db,id,example = 'positive',figure = 'both') {
  const t = db.byId.get(id)
  const {edges,reason} = db.examples.get(id)[example]
  const positive = example === 'positive'
  const relation = edges.map(([a,b]) => '('+a+', '+b+')').join(', ')
  return `<div class="case-row">
      <div class="switch" role="group" aria-label="示例">
        <button data-example="positive" aria-pressed="${positive}">正例</button>
        <button data-example="negative" aria-pressed="${!positive}">反例</button>
      </div>
      <span>R = {${relation}}</span>
      <div class="switch" role="group" aria-label="图示方式">
        <button data-figure="both" aria-pressed="${figure === 'both'}">对照</button>
        <button data-figure="graph" aria-pressed="${figure === 'graph'}">关系图</button>
        <button data-figure="matrix" aria-pressed="${figure === 'matrix'}">关系矩阵</button>
      </div>
    </div>
    <div class="figures ${figure}">
      <div ${figure === 'matrix' ? 'hidden' : ''}><div class="figure-label">${icon('graph')}关系图<small>A = {${vertices.join(', ')}}</small></div>
        ${graph(edges)}</div>
      <div ${figure === 'graph' ? 'hidden' : ''}><div class="figure-label">${icon('matrix')}关系矩阵<small>行起点 · 列终点</small></div>
        ${matrix(edges)}</div>
    </div>
    <div class="verdict ${positive ? '' : 'negative'}" role="status">
      <strong>${icon(positive ? 'correct' : 'incorrect')}${positive ? '满足' : '不满足'}${esc(t.title)}</strong>
      ${esc(reason)}
    </div>`
}
