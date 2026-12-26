import { escapeHtml as esc } from '#app/components/html'
import { practiceClient, mastery, practiceOverview } from '#app/core/practice'

const short = q => q.id.slice(0,7)
const type = q => q.blanks ? '整数填空' : q.type === '选择' ? '单选' : q.type
const levels = ['条件','方法','关键一步','完整解析']
const metric = m => m.count ? m.mean+' 分' : '未练习'
const date = time => new Date(time).toLocaleString('zh-CN',{dateStyle:'short',timeStyle:'short'})

export function mountPractice(root, offline, db, onProfile) {
  const client = practiceClient(offline)
  const key = 'brainsheet-practice-stars'
  let items, records, groups, selected, input = '', rows = [], busy = false
  let stars = new Set()
  try { stars = new Set(JSON.parse(localStorage.getItem(key) || '[]')) } catch {}
  const get = id => root.querySelector('#pb-'+id)
  const buttons = (el, label, value) => el.add(new Option(label,value))
  const linked = q => q.topicIds.map(id => db.byId.get(id)).filter(Boolean)

  function setup() {
    root.innerHTML = `
      <div class="pb-row pb-stats"><strong id="pb-count"></strong><span id="pb-score"></span>
        <span id="pb-due"></span>${offline ? '<small>当前浏览器 · 离线</small>' : ''}</div>
      <details><summary>分阶段记录与复习计划</summary>
        <p>首次答对得 100 分，每级提示减 20 分。错答或跳过得 0 分，重做不改首分。首答均分只反映已练题目的表现。答错、跳过或借助提示后，24 小时后到期。独立答对后移出计划。</p>
        <p id="pb-stages"></p>
        <div class="pb-row" id="pb-profile"></div></details>
      <div class="pb-row pb-filter">
        <input id="pb-search" type="search" aria-label="搜索题库" placeholder="搜题号、题干、知识点">
        <select id="pb-module" aria-label="章节"><option value="">全部章节</option></select>
        <select id="pb-code" aria-label="考点"></select>
        <select id="pb-type" aria-label="题型"><option value="">全部题型</option></select>
        <select id="pb-state" aria-label="练习状态"><option value="">全部状态</option><option value="new">未提交</option>
          <option value="wrong">错题与跳过</option><option value="plan">待复习</option><option value="due">到期复习</option>
          <option value="trial">优先试练</option><option value="star">已收藏</option></select><button data-pb="reset">重置</button>
      </div>
      <div class="pb-layout">
        <article class="coach-exercise"><div id="pb-card"></div><p id="pb-notice" role="alert"></p></article>
        <section class="coach-progress"><div class="pb-row"><strong id="pb-found"></strong>
          <button data-pb="random">随机一题</button></div><div id="pb-list"></div></section>
      </div>`
    for (const v of new Set(items.map(q => q.module))) buttons(get('module'),v,v)
    for (const v of new Set(items.map(type))) buttons(get('type'),v,v)
    for (const id of ['module','code','type','state','search']) get(id).oninput = () => {
      if (id === 'module') setCodes()
      filter()
    }
    setCodes()
  }

  function setCodes() {
    const code = get('code')
    code.replaceChildren(new Option('全部考点',''))
    for (const [id,group] of Object.entries(groups)) {
      const q = group[0]
      if (!get('module').value || get('module').value === q.module) buttons(code,id+' · '+q.syllabusTitle,id)
    }
  }
  function stats() {
    const total = mastery(items,records)
    onProfile(practiceOverview(items,records,db.frequency,Date.now()),{...total,size:items.length})
    get('count').textContent = '已练 '+total.count+' / '+items.length
    get('score').textContent = '首答均分 '+metric(total)
    const phases = {independent:'独立首答', assisted:'提示后作答', repair:'即时订正', retest:'延迟复测'}
    get('stages').textContent = '本版答对次数 / 提交次数　'+Object.entries(phases).map(([key,label]) => {
      const rows = items.map(q => records[q.id]?.phases?.[key]).filter(Boolean)
      const sum = field => rows.reduce((n,row) => n+row[field],0)
      return label+' '+sum('correct')+'/'+sum('attempts')
    }).join('　')
    get('due').textContent = '到期复习 '+items.filter(q => matches(q,'due')).length+' 题'
    const profile = Object.entries(groups).map(([id,g]) => ({ id, title:g[0].syllabusTitle, ...mastery(g,records) }))
      .filter(m => m.count).sort((a,b) => a.mean-b.mean)
    get('profile').innerHTML = profile.map(m =>
      `<button data-pb="topic" data-id="${esc(m.id)}">${esc(m.title)} · ${metric(m)}（${m.count} 题）</button>`
    ).join('') || '<small>提交首题后显示已练考点。</small>'
  }
  function matches(q,mode) {
    const r = records[q.id]
    if (mode === 'star') return stars.has(q.id)
    if (mode === 'trial') return q.trial
    if (mode === 'new') return !r?.first
    if (mode === 'wrong') return (r?.result || r?.first)?.right === false
    if (mode === 'plan') return r?.due != null
    if (mode === 'due') return r?.due != null && r.due <= Date.now()
    return true
  }
  function filter() {
    const query = get('search').value.trim().toLowerCase()
    rows = items.filter(q => (!get('module').value || q.module === get('module').value) &&
      (!get('code').value || q.syllabusId === get('code').value) &&
      (!get('type').value || type(q) === get('type').value) && matches(q,get('state').value) &&
      (!query || [q.id,q.stem,q.syllabusId,q.syllabusTitle,...linked(q).map(t => t.title)].join(' ').toLowerCase().includes(query)))
    select(rows.includes(selected) ? selected : rows[0])
  }
  function select(q) {
    if (selected !== q) input = ''
    selected = q
    get('notice').textContent = ''
    get('found').textContent = rows.length+' 道题'
    get('list').innerHTML = rows.map(x => {
      const r = records[x.id]
      const mark = r?.result ? r.result.right ? '✓' : '×' : r?.level ? 'P'+r.level : ''
      return `<button data-pb="select" data-id="${esc(x.id)}" aria-pressed="${q === x}">
        <small>${short(x)} · ${esc(type(x))}　${stars.has(x.id)?'★ ':''}${mark}</small>
        <span>${esc(x.stem.slice(0,60))}</span></button>`
    }).join('')
    const active = get('list').querySelector('[aria-pressed=true]')
    if (active) {
      const list = get('list')
      if (active.offsetTop < list.scrollTop || active.offsetTop+active.offsetHeight > list.scrollTop+list.clientHeight)
        list.scrollTop = active.offsetTop - list.clientHeight/3
    }
    draw()
  }
  function draw() {
    const q = selected
    if (!q) { get('card').textContent = '没有符合条件的题目，请调整筛选。'; return }
    const r = records[q.id] || {level:0,hints:[]}
    const result = r.result
    const answer = result?.input ?? input
    const index = rows.indexOf(q)
    const choices = q.options.map(o =>
      `<button class="pb-choice" data-pb="pick" data-id="${o.id}" aria-pressed="${answer.includes(o.id)}" ${result?'disabled':''}><b>${o.id}</b>${esc(o.text)}</button>`).join('')
    const cards = linked(q).map(t => `<button data-open="${esc(t.id)}">${esc(t.title)}</button>`).join('')
    const info = result ? `<div class="pb-result ${result.right?'':'pb-wrong'}" role="status">
      <strong>${result.skipped?'已跳过':result.right?'回答正确':'回答有误'} · 本次 ${result.score} 分</strong>
      ${result.message?'<p>'+esc(result.message)+'</p>':''}
      ${r.level === 4 ? '' : '<p>解析　'+esc(r.solution)+'</p>'}</div>` : ''
    get('card').innerHTML = `
      <div class="pb-row"><strong>${short(q)}</strong><small>${esc(type(q))} · ${q.origin==='adapted'?'考纲改编':'资料整理'}</small>
        <button data-pb="star">${stars.has(q.id)?'★ 已收藏':'☆ 收藏'}</button></div>
      <p class="pb-caption">${esc(q.module+' / '+q.syllabusId+' '+q.syllabusTitle)}</p>
      <h2>${esc(q.stem)}</h2>
      ${choices || `<input id="pb-answer" maxlength="200" aria-label="填写答案" value="${esc(answer)}" placeholder="填写 ${q.blanks} 个非负整数，多空用逗号分隔" ${result?'disabled':''}>`}
      ${r.hints.map((h,i) => '<p class="pb-tip">P'+(i+1)+' · '+levels[i]+'　'+esc(h)+'</p>').join('')}
      ${info}
      <div class="pb-row pb-actions">
        ${result ? '<button data-pb="retry">重做</button>' :
          '<button data-pb="submit" class="pb-primary">提交答案</button>'+
          (r.level<4?'<button data-pb="hint">提示 P'+(r.level+1)+' · '+levels[r.level]+'</button>':'')+
          '<button data-pb="skip">跳过 · 计 0 分</button>'}
        <small>${r.first?'首答 '+r.first.score+' 分 · 重做不改分':'答对可得 '+(100-r.level*20)+' 分'}</small>
      </div>
      <p class="pb-caption">本考点首答均分　${metric(mastery(groups[q.syllabusId],records))}${r.due?'　安排复习 '+date(r.due):''}</p>
      ${cards?'<div class="pb-row"><small>关联知识卡</small>'+cards+'</div>':''}
      <div class="pb-row pb-nav"><button data-pb="prev" ${index<=0?'disabled':''}>上一题</button>
        <small>${index+1} / ${rows.length}</small><button data-pb="next" ${index===rows.length-1?'disabled':''}>下一题</button></div>`
    if (get('answer')) {
      get('answer').oninput = e => { input = e.target.value }
      get('answer').onkeydown = e => { if (e.key === 'Enter' && !e.isComposing && !result) save('submit') }
    }
  }
  async function save(action) {
    if (busy) return
    busy = root.inert = true
    const id = selected.id
    try {
      const body = {revision:records[id]?.revision || 0,action}
      if (action === 'submit') body.input = input
      records[id] = await client.save(id,body)
      if (action === 'retry') input = ''
      stats()
      // 筛选结果留在当前题，避免提交后答案解析立刻消失。
      select(selected)
    } catch (e) {
      get('notice').textContent = e.message || '保存失败，请重试'
    } finally { busy = root.inert = false }
  }
  root.onclick = e => {
    const button = e.target.closest('[data-pb]')
    if (!button || busy) return
    const {pb,id} = button.dataset
    if (pb === 'reload') return open()
    if (pb === 'reset' || pb === 'topic') {
      for (const k of ['module','type','state','search']) get(k).value = ''
      setCodes()
      get('code').value = id || ''
      filter()
    } else if (pb === 'select') select(rows.find(x => x.id === id))
    else if (!selected) return
    else if (pb === 'random') select(rows[Math.floor(Math.random()*rows.length)])
    else if (pb === 'prev' || pb === 'next') select(rows[rows.indexOf(selected)+(pb==='prev'?-1:1)])
    else if (pb === 'star') {
      if (stars.has(selected.id)) stars.delete(selected.id)
      else stars.add(selected.id)
      filter()
      try { localStorage.setItem(key,JSON.stringify([...stars])) }
      catch { get('notice').textContent = '收藏仅保留至本次关闭' }
    } else if (pb === 'pick') {
      input = selected.type === '多选' ? (input.includes(id)?input.replace(id,''):input+id) : id
      for (const b of root.querySelectorAll('.pb-choice')) b.setAttribute('aria-pressed',String(input.includes(b.dataset.id)))
    } else save(pb)
  }
  function showTarget(target) {
    const q = items.find(x => x.id === target)
    if (q) {
      for (const k of ['module','type','state','search']) get(k).value = ''
      setCodes()
      get('code').value = q.syllabusId
      selected = q
      input = ''
    }
    stats()
    filter()
  }
  async function open(target) {
    if (busy) return
    if (items) { showTarget(target);return }
    busy = true
    root.textContent = '正在加载题库…'
    try {
      const data = await client.load()
      records = data.records
      items = data.items.sort((a,b) => a.syllabusId.localeCompare(b.syllabusId)||a.id.localeCompare(b.id))
      groups = Object.groupBy(items,q => q.syllabusId)
      setup()
      showTarget(target)
    } catch {
      items = null
      root.innerHTML = '<p role="alert">题库或进度读取失败，请检查后重试。 <button data-pb="reload">重新加载</button></p>'
    } finally { busy = false }
  }
  return { open }
}
