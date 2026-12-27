import { icon, palette } from '#app/components/icons'
import { escapeHtml as esc } from '#app/components/html'
import { draw } from '#app/components/diagrams'
import { badge, bookmark } from '#app/components/cards'
import { exampleView } from '#app/components/properties'

export function details(db, t, withPair = true) {
  const pair = withPair ? db.links.get(t.pairId) : null
  const link = pair ? '<button data-pair="' + pair.id + '">' +
    esc(db.byId.get(pair.left).title) + '与' + esc(db.byId.get(pair.right).title) + '</button>' : ''
  const content = db.examples.has(t.id) ? [
    '<div class="definition"><p>'+esc(t.definition)+'</p><span class="formula">'+esc(t.formula)+'</span></div>',
    '<div id="examples"></div>',
    '<div class="method"><strong>判断方法</strong>'+esc(t.explanation)+'</div>'
  ] : [
    '<p>' + esc(t.definition) + '</p>', t.code && t.diagram==='formula' ? '' : draw(t),
    '<div class="label">' + esc(t.formula) + '</div><p>' + esc(t.explanation) + '</p>',
    '<div class="label">举个例子</div><p>' + esc(t.example) + '</p>'
  ]
  return [
    ...content,
    '<div class="hint"><strong>易错点</strong>' + esc(t.pitfall) + '</div>',
    '<div class="tags"><button data-ai="' + t.id + '">' + icon('ai') + 'AI 解析</button>',
    t.code ? '<button data-open-coach="1" data-value="'+esc(t.id)+'">训练与自查</button>' : '',
    link, '</div>'
  ].join('')
}

export function questionForm(db, t) {
  const pair = db.links.get(t.pairId)
  const options = ['怎么理解','举个例子','哪里容易错']
  if (t.members || (pair && [pair.left,pair.right].includes(t.id))) options.push('概念对比')
  const example = t.check === 'antisymmetry' ? 'R={(1,2),(2,1)}' : 'R={(1,2),(2,3)}'
  return [
    '<div class="label">' + icon('ai') + ' AI 实时解析</div>',
    '<p class="note">本地意图分类与卡片检索 · 支持定义、判断、例子和辨析</p>',
    t.check ? '<div class="note">可直接检验关系，试输入 ' + example + '</div>' : '',
    '<form class="ask" id="ask"><input aria-label="关于当前考点的问题" placeholder="针对这张卡提问…" maxlength="100" id="question" autocomplete="off"><button>解析</button></form>',
    '<div class="tags">' + options.map(q => '<button data-q="' + q + '">' + q + '</button>').join('') + '</div>',
    '<div class="hint" id="result" aria-live="polite"></div>',
    '<div class="ai-light" id="ai-light" hidden>',
    '<div class="label">' + icon('ai') + ' AI 解析</div>',
    '<div id="ai-result" class="ai-light-result" aria-live="polite"></div>',
    '</div>',
    t.members ? '' : '<div class="tags"><button data-open="' + t.id + '">查看知识卡</button></div>'
  ].join('')
}

const LIGHT_KINDS = new Set(['definition', 'method', 'example', 'pitfall', 'compare'])

export function bindQuestions(panel, id, ask, lightAsk) {
  const field = panel.querySelector('#question')
  const result = panel.querySelector('#result')
  const aiBox = panel.querySelector('#ai-light')
  const aiResult = panel.querySelector('#ai-result')
  let abort = null
  let seq = 0

  const resetAi = () => {
    seq++
    if (abort) {
      abort.abort()
      abort = null
    }
    if (aiBox) aiBox.hidden = true
    if (aiResult) aiResult.textContent = ''
  }

  const submit = (q, { ai = true } = {}) => {
    const local = ask(id, q)
    if (result) result.textContent = local.message
    resetAi()
    if (!ai || !lightAsk || !LIGHT_KINDS.has(local.kind)) return
    const current = seq
    const controller = new AbortController()
    abort = controller
    let started = false
    let received = false
    const showBox = () => {
      if (current !== seq) return
      if (aiBox) aiBox.hidden = false
    }
    lightAsk({
      topicId: id,
      question: q,
      signal: controller.signal,
      onStart: () => {
        if (current !== seq) return
        started = true
        showBox()
        if (aiResult && !received) aiResult.textContent = 'AI 解析中…'
      },
      onText: text => {
        if (current !== seq || !text) return
        if (!started) {
          started = true
          showBox()
        }
        if (!received) {
          received = true
          if (aiResult) aiResult.textContent = ''
        }
        if (aiResult) aiResult.textContent += text
      }
    }).then(res => {
      if (current !== seq || !res) return
      if (!started) {
        started = true
        showBox()
      }
      if (aiResult && !received) {
        aiResult.textContent = res.text || '（模型没有返回文本内容）'
      }
    }).catch(error => {
      if (current !== seq || error?.name === 'AbortError') return
      if (!started) {
        started = true
        showBox()
      }
      if (aiResult) aiResult.textContent = 'AI 解析失败：' + String(error?.message || '未知错误')
    })
  }

  panel.querySelector('#ask').onsubmit = e => { e.preventDefault(); submit(field.value) }
  for (const button of panel.querySelectorAll('[data-q]')) {
    // 快捷问题只填入输入框并展示离线解析；必须由用户点击“解析”才调用模型。
    button.onclick = () => { field.value = button.dataset.q; submit(field.value, { ai: false }) }
  }
  // 打开页面时只展示本地解析，避免用户尚未提问就自动请求模型。
  submit('怎么理解', { ai: false })
  field.focus()
  return () => {
    seq++
    if (abort) {
      abort.abort()
      abort = null
    }
  }
}

export function showDialog(db, saved, { id, year, ai }, ask, lightAsk = null) {
  const t = db.entries.get(id)
  const panel = document.getElementById('inside')
  const dialog = document.getElementById('detail')
  const index = db.frequency.years.indexOf(Number(year))
  const note = index < 0 || !db.frequency.counts[id] ? '' : '<div class="note">' + db.frequency.years[index] +
    ' 年 · 模拟数据 · 涉及 ' + db.frequency.counts[id][index] + ' 题，未关联真实试题</div>'
  panel.style.setProperty('--accent', palette[t.chapter].color)
  panel.innerHTML = [
    '<div class="top">', badge(db,t.chapter),
    '<button class="icon" id="close" aria-label="关闭" title="关闭">' + icon('close',22) + '</button></div>', note,
    '<div class="modalhead"><h2 id="dialog-title">' + esc(t.title) + '</h2>', bookmark(t,saved), '</div>',
    '<div id="dialog-body"></div>'
  ].join('')
  dialog.setAttribute('aria-labelledby','dialog-title')
  const body = panel.querySelector('#dialog-body')
  const close = panel.querySelector('#close')
  close.onclick = () => dialog.close()

  // 示例选择只属于这次弹窗。查看解析再返回时仍保留，重新打开时从正例开始。
  let example = 'positive'
  let figure = 'both'
  let cleanupAsk = null
  function paintExample() {
    body.querySelector('#examples').innerHTML = exampleView(db,id,example,figure)
  }
  function display(asking) {
    if (cleanupAsk) {
      cleanupAsk()
      cleanupAsk = null
    }
    dialog.classList.toggle('with-examples',!asking && db.examples.has(id))
    body.innerHTML = asking ? questionForm(db,t) : details(db,t)
    if (!asking && db.examples.has(id)) paintExample()
    if (!dialog.open) dialog.showModal()
    dialog.scrollTop = 0
    if (asking) cleanupAsk = bindQuestions(panel,id,ask,lightAsk)
    else close.focus()
  }
  dialog.onclose = () => {
    if (cleanupAsk) {
      cleanupAsk()
      cleanupAsk = null
    }
  }
  body.onclick = e => {
    const d = e.target.closest('button')?.dataset
    if (!d) return
    if (d.example || d.figure) {
      example = d.example || example
      figure = d.figure || figure
      paintExample()
      const control = d.example ? '[data-example]' : '[data-figure]'
      body.querySelector(control+'[aria-pressed="true"]').focus({preventScroll:true})
    } else if (d.ai || d.open) {
      e.stopPropagation()
      display(!!d.ai)
    }
  }
  display(ai)
}
