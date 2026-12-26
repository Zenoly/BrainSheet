import { icon, palette } from '#app/components/icons'
import { escapeHtml as esc } from '#app/components/html'
import { draw } from '#app/components/diagrams'
import { badge, bookmark } from '#app/components/cards'

function details(db, t) {
  const pair = db.links.get(t.pairId)
  const link = pair ? '<button data-pair="' + pair.id + '">' +
    esc(db.byId.get(pair.left).title) + '与' + esc(db.byId.get(pair.right).title) + '</button>' : ''
  return [
    '<p>' + esc(t.definition) + '</p>', draw(t),
    '<div class="label">' + esc(t.formula) + '</div><p>' + esc(t.explanation) + '</p>',
    '<div class="label">举个例子</div><p>' + esc(t.example) + '</p>',
    '<div class="hint"><strong>易错点</strong>' + esc(t.pitfall) + '</div>',
    '<div class="tags"><button data-ai="' + t.id + '">' + icon('ai') + 'AI 解析</button>',
    link, '</div>'
  ].join('')
}

function questionForm(db, t) {
  const pair = db.links.get(t.pairId)
  const options = ['怎么理解','举个例子','哪里容易错']
  if (pair && [pair.left,pair.right].includes(t.id)) options.push('概念对比')
  const example = t.check === 'antisymmetry' ? 'R={(1,2),(2,1)}' : 'R={(1,2),(2,3)}'
  return [
    '<div class="label">' + icon('ai') + ' AI 实时解析</div>',
    '<p class="note">本地意图分类与卡片检索 · 支持定义、判断、例子和辨析</p>',
    t.check ? '<div class="note">可直接检验关系，试输入 ' + example + '</div>' : '',
    '<form class="ask" id="ask"><input aria-label="关于当前考点的问题" placeholder="针对这张卡提问…" maxlength="100" id="question" autocomplete="off"><button>解析</button></form>',
    '<div class="tags">' + options.map(q => '<button data-q="' + q + '">' + q + '</button>').join('') + '</div>',
    '<div class="hint" id="result" aria-live="polite"></div>',
    '<div class="tags"><button data-open="' + t.id + '">查看知识卡</button></div>'
  ].join('')
}

export function showDialog(db, saved, { id, year, ai }, ask) {
  const t = db.byId.get(id)
  const panel = document.getElementById('inside')
  const dialog = document.getElementById('detail')
  const index = db.frequency.years.indexOf(Number(year))
  const note = index < 0 ? '' : '<div class="note">' + db.frequency.years[index] +
    ' 年 · 模拟数据 · 涉及 ' + db.frequency.counts[id][index] + ' 题，未关联真实试题</div>'
  panel.style.setProperty('--accent', palette[t.chapter].color)
  panel.innerHTML = [
    '<div class="top">', badge(db,t.chapter),
    '<button class="icon" id="close" title="关闭">' + icon('close',22) + '</button></div>', note,
    '<div class="modalhead"><h2 id="dialog-title">' + esc(t.title) + '</h2>', bookmark(t,saved), '</div>',
    ai ? questionForm(db,t) : details(db,t)
  ].join('')
  dialog.setAttribute('aria-labelledby','dialog-title')
  const close = panel.querySelector('#close')
  close.onclick = () => dialog.close()
  if (!dialog.open) dialog.showModal()
  dialog.scrollTop = 0
  if (!ai) return close.focus()
  const field = panel.querySelector('#question')
  const submit = q => { panel.querySelector('#result').textContent = ask(id,q).message }
  panel.querySelector('#ask').onsubmit = e => { e.preventDefault(); submit(field.value) }
  for (const button of panel.querySelectorAll('[data-q]')) {
    button.onclick = () => { field.value = button.dataset.q; submit(field.value) }
  }
  submit('怎么理解')
  field.focus()
}
