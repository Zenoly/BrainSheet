import { escapeHtml as esc } from '#app/components/html'
import { practiceClient, mastery, practiceOverview, independentStats } from '#app/core/practice'

import { mountReference } from '#app/components/reference'
import { mountSyllabus } from '#app/components/syllabus'

const stages = { initial:'初测',variant:'强化变式',retest:'独立复测',practice:'自由练习' }
const difficulties = {basic:'基础',standard:'标准',advanced:'进阶'}
const short = q => q.id.slice(0,7)
const type = q => q.blanks ? '整数填空' : q.type === '选择' ? '单选' : q.type
const levels = ['条件','方法','关键一步','完整解析']
const metric = m => m.count ? m.mean+' 分' : '未练习'
const date = time => new Date(time).toLocaleString('zh-CN',{dateStyle:'short',timeStyle:'short'})

export function mountPractice(root, offline, db, onProfile) {
  const client = practiceClient(offline,db.paths,db.trialOnly)
  let openCard
  const paths = new Map(db.paths.map(p => [p.id,p]))
  const errors = new Map(db.misconceptions.map(m => [m.id,m]))
  const key = db.trialOnly ? 'brainsheet-trial-stars-v3' : 'brainsheet-practice-stars'
  let items, records, groups, selected, input = '', rows = [], busy = false
  let stars = new Set()
  try { stars = new Set(JSON.parse(localStorage.getItem(key) || '[]')) } catch {}
  const get = id => root.querySelector('#pb-'+id)
  const buttons = (el, label, value) => el.add(new Option(label,value))
  const linked = q => q.topicIds.map(id => db.byId.get(id)).filter(Boolean)

  function setup() {
    root.innerHTML = `
      <div class="pb-row pb-stats"><strong id="pb-count"></strong><span id="pb-score"></span>
        <span id="pb-p0"></span><span id="pb-due"></span>${offline ? '<small>当前浏览器 · 离线</small>' : ''}</div>
      <details id="pb-syllabus"></details>
      <details id="pb-reference"></details>
      <p id="pb-scope" class="pb-caption">默认试练 241 题，部分变式须先完成初测。重置可浏览全部 598 题。当前为试练版，请勿据此评定全课程掌握程度。</p>
      <details><summary>分阶段记录与复习计划</summary>
        <p id="pb-policy">选择「初测」开始一组训练，提交后做变式，变式首交 24 小时后解锁另一道复测题。诊断与复测无提示。画像中每组计一次，独立复测替代诊断分。自由练习安排同题复习。</p>
        <p>首次答对得 100 分，每级提示减 20 分。错答或跳过得 0 分，重做不改首分。首答均分只反映已练题目的表现。自由练习答错、跳过或借助提示后，24 小时后到期。独立答对后移出计划。</p>
        <p>独立首答率只计新版首次实际提交且此前未获提示、未见解析的作答，同一任务只计一次。只看解析不计分，24 小时后可复习。展开提示会更新最近帮助时间。</p>
        <p id="pb-stages"></p><p id="pb-errors"></p>
        <div class="pb-row" id="pb-profile"></div></details>
      <div class="pb-row pb-filter">
        <input id="pb-search" type="search" aria-label="搜索题库" placeholder="搜题号、题干、知识点">
        <select id="pb-module" aria-label="章节"><option value="">全部章节</option></select>
        <select id="pb-code" aria-label="考点"></select>
        <select id="pb-type" aria-label="题型"><option value="">全部题型</option></select>
        <select id="pb-stage" aria-label="训练阶段"><option value="">全部阶段</option></select>
        <select id="pb-difficulty" aria-label="难度"><option value="">全部难度</option></select>
        <select id="pb-error" aria-label="已记录的错因"><option value="">全部错因</option></select>
        <select id="pb-state" aria-label="练习状态"><option value="">全部状态</option><option value="new">未提交</option>
          <option value="wrong">错题与跳过</option><option value="plan">待复习</option><option value="due">到期复习</option>
          <option value="trial" selected>优先试练</option><option value="star">已收藏</option></select><button data-pb="reset">重置</button>
      </div>
      <div class="pb-layout">
        <article class="coach-exercise"><div id="pb-card"></div><p id="pb-notice" role="alert"></p></article>
        <section class="coach-progress"><div class="pb-row"><strong id="pb-found"></strong>
          <button data-pb="random">随机一题</button></div><div id="pb-list"></div></section>
      </div>`
    for (const v of new Set(items.map(q => q.module))) buttons(get('module'),v,v)
    for (const v of new Set(items.map(type))) buttons(get('type'),v,v)
    if (db.trialOnly) {
      get('reference').hidden = true
      get('stage').hidden = true
      get('scope').textContent='独立试练版 · 全部 '+items.length+' 题均可直接作答。进度只保存在此浏览器，与网站分开。'
      get('policy').textContent='本包使用自由练习模式，答错或借助提示后安排同题复习。'
    } else mountReference(get('reference'),db.references)
    openCard = mountSyllabus(get('syllabus'),db,groups)
    for (const [k,label] of Object.entries(stages)) buttons(get('stage'),label,k)
    for (const [k,label] of Object.entries(difficulties)) buttons(get('difficulty'),label,k)
    for (const m of db.misconceptions) buttons(get('error'),m.name,m.id)
    for (const id of ['module','code','type','state','search','stage','difficulty','error']) get(id).oninput = () => {
      if (get('state').value==='trial' && (id==='stage' || id==='error' ||
          (id==='search' && /^QB/i.test(get('search').value.trim())))) get('state').value=''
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
    const overview = practiceOverview(items,records,db.frequency,Date.now())
    onProfile(overview,{...total,size:items.length},{questions:items,records})
    get('count').textContent = '已练 '+total.count+' / '+items.length
    get('score').textContent = '首答均分 '+metric(total)
    const p0 = independentStats(items,records)
    get('p0').textContent='独立首答 '+(p0.count ? p0.correct+'/'+p0.count+' · '+p0.rate+'%' : '暂无样本')
    const phases = {independent:'独立首答', assisted:'提示后作答', repair:'即时订正', retest:'延迟复测', exposed:'看过解析或同题后作答', repeat:'答对后重复练习'}
    get('stages').textContent = '本版答对次数 / 提交次数　'+Object.entries(phases).map(([key,label]) => {
      const rows = items.map(q => records[q.id]?.phases?.[key]).filter(Boolean)
      const sum = field => rows.reduce((n,row) => n+row[field],0)
      return label+' '+sum('correct')+'/'+sum('attempts')
    }).join('　')
    get('due').textContent = '到期复习 '+items.filter(q => matches(q,'due')).length+' 题'
    const all = Object.values(records)
    const counts = db.misconceptions.map(m => [m.name,all.reduce((sum,r)=>sum+(r.errorCounts?.[m.id]||0),0)])
    get('errors').textContent = '提示后提交 '+all.reduce((sum,r)=>sum+(r.hintedAttempts||0),0)+' 次　可能错因　'+
      (counts.filter(([,n])=>n).map(([label,n])=>label+' '+n+' 次').join('　') || '尚无匹配')
    const profile = Object.entries(groups).map(([id,g]) => ({ id, title:g[0].syllabusTitle,
      score:overview.rows.find(x=>x.topicId===g[0].knowledgeId)?.score, ...mastery(g,records) }))
      .filter(m => m.count).sort((a,b) => a.mean-b.mean)
    get('profile').innerHTML = profile.map(m =>
      `<button data-pb="topic" data-id="${esc(m.id)}">${esc(m.title)} · 首答 ${metric(m)}（${m.count} 题）· 画像 ${m.score ?? "待测"}</button>`
    ).join('') || '<small>提交首题后显示已练考点。</small>'
  }
  function matches(q,mode) {
    const r = records[q.id]
    if (mode === 'star') return stars.has(q.id)
    if (mode === 'trial') return q.trial
    if (mode === 'new') return !r?.first
    if (mode === 'wrong') return (r?.result || r?.first)?.right === false
    if (q.stage === 'retest' && !r?.first && q.releaseAt != null && ['due','plan'].includes(mode))
      return mode === 'plan' || !q.locked
    if (mode === 'plan') return r?.due != null
    if (mode === 'due') return r?.due != null && r.due <= Date.now()
    return true
  }
  function filter() {
    const query = get('search').value.trim().toLowerCase()
    rows = items.filter(q => (!get('module').value || q.module === get('module').value) &&
      (!get('code').value || q.syllabusId === get('code').value) &&
      (!get('stage').value || q.stage === get('stage').value) &&
      (!get('difficulty').value || q.difficulty === get('difficulty').value) &&
      (!get('error').value || records[q.id]?.errorCounts?.[get('error').value]) &&
      (!get('type').value || type(q) === get('type').value) && matches(q,get('state').value) &&
      (!query || [q.id,q.stem,q.syllabusId,q.syllabusTitle,...linked(q).map(t => t.title)].join(' ').toLowerCase().includes(query)))
    select(rows.includes(selected) ? selected : rows.find(x=>!x.locked) || rows[0])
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
        <small>${short(x)} · ${stages[x.stage]} · ${esc(type(x))}　${stars.has(x.id)?'★ ':''}${mark}</small>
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
  function pathBar(q) {
    if (q.repeatOf) return '<p>同任务复习，不计入独立首答。'+(q.locked ?
      (q.releaseAt==null ? '<button data-pb="jump" data-id="'+esc(q.repeatOf)+'">先完成 '+esc(q.repeatOf.slice(0,7))+'</button>' :
      '开放时间 '+date(q.releaseAt)+' <button data-pb="refresh">刷新</button>') : '')+'</p>'
    const p = paths.get(q.pathId)
    if (!p) return q.legacy ? '<small>已接触过这组题，保留为自由练习</small>' : ''
    const next = items.find(x=>x.id===q.nextId)
    const action = !next ? '本组已完成' : next.locked
      ? '复测开放时间　'+date(q.releaseAt)+' <button data-pb="refresh">刷新</button>'
      : next === q ? '请完成本阶段' :
        '<button data-pb="jump" data-id="'+esc(next.id)+'">去做'+stages[next.stage]+'</button>'
    return '<div class="pb-row pb-path"><strong>'+esc(p.name)+'</strong><small>初测 → 变式 → 24 小时后独立复测</small>'+action+'</div>'
  }
  function draw() {
    const q = selected
    if (!q) { get('card').textContent = '没有符合条件的题目，请调整筛选。'; return }
    const r = records[q.id] || {level:0,hints:[]}
    if (q.locked) {
      get('card').innerHTML = '<strong>'+short(q)+' · '+stages[q.stage]+'未解锁</strong>'+pathBar(q)+
        '<p>题面在完成前序步骤并到期后显示。</p>'
      return
    }
    if (r.viewing) {
      get('card').innerHTML='<strong>'+short(q)+' · 仅查看解析</strong><h2>'+esc(q.stem)+'</h2>'+
        q.options.map(o=>'<p>'+esc(o.id+'　'+o.text)+'</p>').join('')+
        '<p class="pb-tip">'+esc(r.solution)+'</p><p>本次未计分，后续作答不计为独立首答。</p>'+
        '<button data-pb="retry">收起解析并练习</button>'
      return
    }
    const result = r.result
    const strategies = (result?.errorIds || []).map(id=>errors.get(id)).filter(Boolean)
      .map(m=>'<p>可能错因　'+esc(m.name)+' · '+esc(m.strategy)+'</p>').join('')
    const guided = q.stage === 'practice' || q.stage === 'variant'
    const answer = result?.input ?? input
    const index = rows.indexOf(q)
    const choices = q.options.map(o =>
      `<button class="pb-choice" data-pb="pick" data-id="${o.id}" aria-pressed="${answer.includes(o.id)}" ${result?'disabled':''}><b>${o.id}</b>${esc(o.text)}</button>`).join('')
    const cards = linked(q).map(t => `<button data-open="${esc(t.id)}">${esc(t.title)}</button>`).join('')
    const info = result ? `<div class="pb-result ${result.right?'':'pb-wrong'}" role="status">
      <strong>${result.skipped?'已跳过':result.right?'回答正确':'回答有误'} · 本次 ${result.score} 分</strong>
      ${result.message?'<p>'+esc(result.message)+'</p>':''}
      ${strategies}
      ${r.level === 4 ? '' : '<p>解析　'+esc(r.solution)+'</p>'}</div>` : ''
    get('card').innerHTML = `
      <div class="pb-row"><strong>${short(q)}</strong><small>${stages[q.stage]} · ${difficulties[q.difficulty]} · ${esc(type(q))} · ${q.origin==='adapted'?'考纲改编':'资料整理'}</small>
        <button data-pb="star">${stars.has(q.id)?'★ 已收藏':'☆ 收藏'}</button></div>
      <p class="pb-caption">${esc(q.module+' / '+q.syllabusId+' '+q.syllabusTitle)}</p>
      ${pathBar(q)}
      ${q.trialHold==='review'?'<small>第二轮退修 · 已改文，待复审</small>':''}
      ${!result && r.solutionSeenAt!=null && !r.first?'<small>已看过解析 · 本次不计入独立首答</small>':''}
      <h2>${esc(q.stem)}</h2>
      ${choices || `<input id="pb-answer" maxlength="200" aria-label="填写答案" value="${esc(answer)}" placeholder="填写 ${q.blanks} 个非负整数，多空用逗号分隔" ${result?'disabled':''}>`}
      ${r.hints.map((h,i) => '<p class="pb-tip">P'+(i+1)+' · '+levels[i]+'　'+esc(h)+'</p>').join('')}
      ${info}
      <div class="pb-row pb-actions">
        ${result ? '<button data-pb="retry">重做</button>' :
          '<button data-pb="submit" class="pb-primary">提交答案</button>'+
          (guided && r.level<4?'<button data-pb="hint">提示 P'+(r.level+1)+' · '+levels[r.level]+'</button>':'')+
          (q.pathId?'':'<button data-pb="view">只看解析</button><button data-pb="skip">跳过 · 计 0 分</button>')}
        <small>${r.first?'首答 '+r.first.score+' 分 · 重做不改分':'答对可得 '+(100-r.level*20)+' 分'}</small>
      </div>
      <p class="pb-caption">本考点首答均分　${metric(mastery(groups[q.syllabusId],records))}${r.due?'　安排复习 '+date(r.due):''}</p>
      <button data-pb="study">查看考纲卡 · ${esc(db.courseById.get(q.knowledgeId).title)}</button>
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
      if ((selected.pathId && action === 'submit') || selected.sameTaskId) await refresh()
      if (action === 'retry') input = ''
      stats()
      // 筛选结果留在当前题，避免提交后答案解析立刻消失。
      select(selected)
    } catch (e) {
      get('notice').textContent = e.message || '保存失败，请重试'
    } finally { busy = root.inert = false }
  }
  async function refresh() {
    const data = await client.load()
    records = data.records
    const changes = new Map(data.items.map(x=>[x.id,x]))
    for (const q of items) Object.assign(q,changes.get(q.id))
  }
  root.onclick = async e => {
    const button = e.target.closest('[data-pb]')
    if (!button || busy) return
    const {pb,id} = button.dataset
    if (pb === 'study') return openCard(selected.knowledgeId)
    if (pb === 'jump') return showTarget(id)
    if (pb === 'refresh') {
      busy = root.inert = true
      try { await refresh(); stats(); filter() }
      catch { get('notice').textContent = '刷新失败，请重试' }
      finally { busy = root.inert = false }
      return
    }
    if (pb === 'reload') return open()
    if (pb === 'reset' || pb === 'topic') {
      get('syllabus').open = false
      for (const k of ['module','type','state','search','stage','difficulty','error']) get(k).value = ''
      setCodes()
      get('code').value = id || ''
      filter()
    } else if (pb === 'select') select(rows.find(x => x.id === id))
    else if (!selected) return
    else if (pb === 'random') {
      const available = rows.filter(q=>!q.locked)
      if (available.length) select(available[Math.floor(Math.random()*available.length)])
    }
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
  function showTarget(target, code) {
    const q = items.find(x => x.id === target)
    if (q) {
      for (const k of ['module','type','state','search','stage','difficulty','error']) get(k).value = ''
      setCodes()
      get('code').value = q.syllabusId
      selected = q
      input = ''
    } else if (code) {
      // 从考点学习情况跳转时按考纲编号筛选，选中该考点第一道可做的题。
      for (const k of ['module','type','state','search','stage','difficulty','error']) get(k).value = ''
      setCodes()
      get('code').value = code
      selected = null
      input = ''
    }
    stats()
    filter()
  }
  async function open(target, code) {
    if (busy) return
    if (items) {
      if (items.some(q => q.locked && q.releaseAt != null && q.releaseAt <= Date.now())) {
        try { await refresh() } catch { get('notice').textContent = '刷新失败，请重试';return }
      }
      showTarget(target,code)
      return
    }
    busy = true
    root.textContent = '正在加载题库…'
    try {
      const data = await client.load()
      records = data.records
      items = data.items.sort((a,b) => a.syllabusId.localeCompare(b.syllabusId)||a.id.localeCompare(b.id))
      groups = Object.groupBy(items,q => q.syllabusId)
      setup()
      showTarget(target,code)
    } catch {
      items = null
      root.innerHTML = '<p role="alert">题库或进度读取失败，请检查后重试。 <button data-pb="reload">重新加载</button></p>'
    } finally { busy = false }
  }
  return { open }
}
