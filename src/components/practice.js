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
      <section class="pb-overview" aria-labelledby="pb-heading">
        <div class="pb-row pb-heading">
          <strong id="pb-heading">我的学习情况</strong>
          <button data-pb="toggle" aria-controls="pb-detail" aria-expanded="false">统计详情</button>
          <button data-pb="toggle" aria-controls="pb-rules" aria-expanded="false">评分规则</button>
        </div>
        <div class="pb-stats">
          <div><span>已练习</span><strong id="pb-count"></strong></div>
          <div><span>独立首答正确率</span><strong id="pb-p0"></strong></div>
          <div><span>首答平均分</span><strong id="pb-score"></strong></div>
          <button data-pb="filter" data-id="plan"><span>待复习</span><strong id="pb-plan"></strong></button>
          <button data-pb="filter" data-id="wrong"><span>错题与跳过</span><strong id="pb-wrong"></strong></button>
        </div>
        <div class="pb-row pb-review"><b>复习计划</b><span id="pb-due"></span>
          <button data-pb="filter" data-id="due" hidden>开始复习 →</button>
        </div>
        <div id="pb-detail" class="pb-extra" hidden>
          <b>各类作答 · 答对次数 / 提交次数</b>
          <div id="pb-stages"></div><p id="pb-errors"></p>
          <p>独立首答正确率只统计首次提交前没看过提示、解析或同题的作答。同一任务只算一次，跳过和缺少记录的旧作答不计入。</p>
        </div>
        <div id="pb-rules" class="pb-extra" hidden>
          <p><b>首答得分</b>　首次答对得 100 分，每用一级提示减 20 分。答错或跳过得 0 分，重做不改首分。只看解析不计分。</p>
          <p id="pb-policy"><b>分组训练</b>　先做初测，再做变式。首次提交变式 24 小时后解锁新题复测。初测和复测没有提示。每组只计一次，复测成绩替代初测成绩。</p>
          <p><b>同题复习</b>　自由练习中答错、跳过、借助提示作答或只看解析，24 小时后可复习。独立答对后移出计划。展开提示会更新最近帮助时间。</p>
          <p><b>掌握度评分</b>　按关联的知识卡汇总，自由练习优先看最近的独立成绩。练习较少时，分数仅供参考。</p>
        </div>
        <div class="pb-topics"><b>知识点掌握情况</b><div id="pb-profile"></div></div>
      </section>
      <div class="pb-row pb-scope-row">
        <p id="pb-scope" class="pb-caption">${offline ? '浏览器离线版 · ' : ''}默认试练 ${items.filter(q=>q.trial).length} 题，重置可查看全部 ${items.length} 题。部分变式需先完成初测。</p>
        <button data-pb="toggle" aria-controls="pb-resources" aria-expanded="false">学习资料</button>
      </div>
      <div id="pb-resources" class="pb-resources" hidden>
        <details id="pb-syllabus"></details>
        <details id="pb-reference"></details>
      </div>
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
      get('policy').hidden = true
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

  function setPanel(panel,expanded) {
    panel.hidden = !expanded
    root.querySelector(`[aria-controls="${panel.id}"]`).setAttribute('aria-expanded',String(expanded))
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
    onProfile(overview,{...total,size:items.length})
    get('count').textContent = total.count+' / '+items.length
    get('score').textContent = total.count ? metric(total) : '—'
    const p0 = independentStats(items,records)
    get('p0').innerHTML = p0.count ? `${p0.rate}% <small>(${p0.correct}/${p0.count})</small>` : '—'
    const phases = {independent:'独立首答', assisted:'提示后作答', repair:'即时订正', retest:'延迟复测', exposed:'看过解析或同题后作答', repeat:'答对后重复练习'}
    get('stages').innerHTML = Object.entries(phases).map(([key,label]) => {
      const rows = items.map(q => records[q.id]?.phases?.[key]).filter(Boolean)
      const sum = field => rows.reduce((n,row) => n+Number(row[field]),0)
      const attempts = sum('attempts')
      return attempts ? `<span>${label} <b>${sum('correct')}/${attempts}</b></span>` : ''
    }).join('') || '还没有提交记录。'
    const plan = items.filter(q => matches(q,'plan'))
    const due = plan.filter(q => matches(q,'due')).length
    const wrong = items.filter(q => matches(q,'wrong')).length
    get('plan').textContent = plan.length+' 题'
    get('wrong').textContent = wrong+' 题'
    get('plan').parentElement.disabled = !plan.length
    get('wrong').parentElement.disabled = !wrong
    get('due').nextElementSibling.hidden = !due
    get('due').textContent = due ? due+' 题已到期' : plan.length
      ? '下次复习时间 '+date(Math.min(...plan.map(q => records[q.id]?.due ?? q.releaseAt)))
      : '暂无待复习题目'
    const all = Object.values(records)
    const counts = db.misconceptions.map(m => [m.name,all.reduce((sum,r)=>sum+(r.errorCounts?.[m.id]||0),0)])
    const causes = counts.filter(([,n])=>n).map(([label,n])=>label+' '+n+' 次')
    get('errors').textContent = '提示后提交 '+all.reduce((sum,r)=>sum+(r.hintedAttempts||0),0)+' 次'+
      (causes.length ? '　可能错因　'+causes.join('　') : '')
    const profile = Object.entries(groups).map(([id,g]) => ({ id, title:g[0].syllabusTitle,
      score:overview.rows.find(x=>x.topicId===g[0].knowledgeId)?.score, ...mastery(g,records) }))
      .filter(m => m.count).sort((a,b) => a.mean-b.mean)
    const topic = m => `<button data-pb="topic" data-id="${esc(m.id)}">
      <span>${esc(m.title)}</span><small>已练 ${m.count} 题 · 首答均分 ${metric(m)}</small>
      <b class="${m.score != null && m.score < 60 ? 'pb-weak' : ''}">掌握度 ${m.score == null ? '待测' : m.score+' 分'}</b>
      ${m.count === 1 ? '<small>再练几题，看看是否掌握</small>' : ''}</button>`
    const expanded = get('profile').querySelector('details')?.open
    get('profile').innerHTML = profile.length ? topic(profile[0]) + (profile.length > 1
      ? `<details ${expanded ? 'open' : ''}><summary>查看其余 ${profile.length-1} 个考点</summary>${profile.slice(1).map(topic).join('')}</details>` : '')
      : '完成第一题后查看考点成绩'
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
    if (pb === 'study') {
      setPanel(get('resources'),true)
      return openCard(selected.knowledgeId)
    }
    if (pb === 'jump') return showTarget(id)
    if (pb === 'refresh') {
      busy = root.inert = true
      try { await refresh(); stats(); filter() }
      catch { get('notice').textContent = '刷新失败，请重试' }
      finally { busy = root.inert = false }
      return
    }
    if (pb === 'reload') return open()
    if (pb === 'toggle') {
      const panel = root.querySelector('#'+button.getAttribute('aria-controls'))
      setPanel(panel,panel.hidden)
      return
    }
    if (pb === 'reset' || pb === 'topic' || pb === 'filter') {
      setPanel(get('resources'),false)
      get('syllabus').open = false
      get('reference').open = false
      for (const k of ['module','type','state','search','stage','difficulty','error']) get(k).value = ''
      setCodes()
      if (pb === 'filter') get('state').value = id
      else get('code').value = id || ''
      filter()
      if (pb !== 'reset') get('state').scrollIntoView({block:'nearest'})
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
  function showTarget(target) {
    const q = items.find(x => x.id === target)
    if (q) {
      for (const k of ['module','type','state','search','stage','difficulty','error']) get(k).value = ''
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
    if (items) {
      if (items.some(q => q.locked && q.releaseAt != null && q.releaseAt <= Date.now())) {
        try { await refresh() } catch { get('notice').textContent = '刷新失败，请重试';return }
      }
      showTarget(target)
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
      showTarget(target)
    } catch {
      items = null
      root.innerHTML = '<p role="alert">题库或进度读取失败，请检查后重试。 <button data-pb="reload">重新加载</button></p>'
    } finally { busy = false }
  }
  return { open }
}
