import { escapeHtml as esc } from '#app/components/html'
import { answer } from '#app/ai/answer'

export function mountSyllabus(panel, db, groups, onChoose) {
  const cards = db.syllabusCards
  panel.innerHTML = '<summary>考纲背诵与自查 · '+cards.length+' 张卡</summary>'+
    '<div class="pb-card-tools">'+
      '<select aria-label="选择考纲卡"></select>'+
      '<div class="pb-card-steps"><button data-step="-1">上一张</button><button data-step="1">下一张</button></div>'+
      '<div class="pb-card-action"></div>'+
    '</div><div class="pb-study"></div>'
  const select = panel.querySelector('select')
  const action = panel.querySelector('.pb-card-action')
  const body = panel.querySelector('.pb-study')
  for (const t of cards) select.add(new Option(t.code+' · '+t.title,t.id))
  function render(id) {
    const t = db.courseById.get(id)
    select.value = id
    const task = t.selfCheck
    const count = groups[t.code]?.length
    action.innerHTML = count
      ? '<button data-pb="topic" data-id="'+esc(t.code)+'">本考点训练 · '+count+' 题</button>'
      : '<small>暂无练习题</small>'
    body.innerHTML = '<h2>'+esc(t.title)+'</h2><details><summary>回想定义和公式，再展开核对</summary>'+
      [['定义',t.definition],['公式或判据',t.formula],['例子',t.example],['易错点',t.pitfall],['方法',t.explanation]]
        .map(([k,v])=>'<p><strong>'+k+'</strong>　'+esc(v)+'</p>').join('')+'</details>'+
      (t.prerequisites.length ? '<div class="pb-row">先修 '+t.prerequisites.map(k=>
        '<button data-prereq="'+esc(k)+'">'+esc(db.courseById.get(k).title)+'</button>').join('')+'</div>' : '')+
      (task ? '<p>'+esc(task.origin)+'　'+esc(task.stem)+'</p><details><summary>核对解答</summary><p>'+
        esc(task.value)+'　'+esc(task.proof)+'</p></details>' : '')+
      '<form class="pb-row"><input aria-label="考纲卡提问" maxlength="100" placeholder="例如，怎么判断？"><button>问这张卡</button></form><p role="status"></p>'
    body.querySelector('form').onsubmit = e => {
      e.preventDefault()
      body.querySelector('[role=status]').textContent = answer(db,id,body.querySelector('input').value).message
    }
  }
  function choose(id) {
    render(id)
    onChoose(db.courseById.get(id))
  }
  select.oninput = () => choose(select.value)
  panel.onclick = e => {
    const {step,prereq} = e.target.dataset
    if (step) choose(cards[(select.selectedIndex+Number(step)+cards.length)%cards.length].id)
    if (prereq) choose(prereq)
  }
  render(select.value)
  return (id,expand=true) => {
    render(id)
    if (!expand) return
    panel.open = true
    panel.scrollIntoView({block:'nearest'})
  }
}
