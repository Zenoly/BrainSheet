import { escapeHtml as esc } from '#app/components/html'

const stages = { initial:'初测', variant:'变式', retest:'复测' }

// A 联调用的最小视图。B 可沿用操作协议替换布局。
export function paintCoach(state) {
  const root = document.getElementById('coach-body')
  const focused = document.activeElement
  const q = state.question
  const storageNote = state.offline ? '进度仅保存在当前浏览器（离线）' : '进度仅保存在本机 SQLite'
  const buttons = state.questions.map(item =>
    '<button data-coach="question" data-value="'+esc(item.id)+'" aria-pressed="'+(item.id === q?.id)+'">' +
    esc(item.title)+' · '+stages[item.stage]+(item.submitted ? ' · 已提交' : '')+'</button>')
  let content = ''
  if (q) {
    const choices = [...q.options,{id:'skip',text:'不会'}].map(o =>
      '<button data-coach="choose" data-value="'+esc(o.id)+'" aria-pressed="'+(q.selected === o.id)+'"' +
      (q.submitted ? ' disabled' : '')+'>'+esc(o.text)+'</button>')
    content = '<p>关系 R = '+esc(q.relation)+' 是否满足'+esc(q.title)+'？</p>'+choices.join('')
    if (q.hint) content += '<p>P'+q.maxHint+' · '+esc(q.hint)+'</p>'
    if (q.submitted) {
      content += '<p class="coach-result">已提交 · '+esc(new Date(q.submittedAt).toLocaleString('zh-CN'))+'</p>' +
        (q.result?.feedback ? '<p class="coach-feedback"></p>' : '')+'<p class="coach-solution"></p>'
    } else {
      content += '<div class="tags">'+(q.canHint ? '<button data-coach="hint">提示 P'+(q.maxHint+1)+'</button>' : '')+
        '<button data-coach="submit"'+(q.selected ? '' : ' disabled')+'>提交答案</button></div>'
    }
  }
  root.innerHTML = '<p class="note">'+(state.sample ? '初测样例 · ' : '')+storageNote+'</p>' +
    '<fieldset '+(state.busy || state.error ? 'disabled' : '')+'><div class="tags">'+buttons.join('')+'</div>'+
    content+'</fieldset>'+
    (state.busy ? '<p>正在处理进度…</p>' : '')+
    (state.error ? '<p role="alert">'+esc(state.error)+' <button data-coach="retry">重试</button></p>' : '')
  if (q?.submitted) {
    root.querySelector('.coach-solution').textContent = q.solution
    if (q.result?.feedback) root.querySelector('.coach-feedback').textContent = q.result.feedback
  }
  if (focused?.dataset.coach) {
    const match = [...root.querySelectorAll('button')].find(b =>
      b.dataset.coach === focused.dataset.coach && b.dataset.value === focused.dataset.value)
    match?.focus({preventScroll:true})
  }
}
