import { renderSubjectMenu } from '#app/core/subjects'

export function createSubjectController({
  model,
  document: doc = globalThis.document,
  notify = () => {}
}) {
  const wrap = doc.getElementById('subject-wrap')
  const btn = doc.getElementById('subject-btn')
  const menu = doc.getElementById('subject-menu')
  const name = doc.getElementById('subject-name')
  const current = model.defaultId
  if (!wrap || !btn || !menu || !name) {
    return { open: () => {}, close: () => {}, current: () => current }
  }
  name.textContent = model.get(current).name
  btn.title = '切换学科'
  btn.setAttribute('aria-label','当前学科 '+model.get(current).name+'，点击切换学科')

  function close() {
    menu.hidden = true
    btn.setAttribute('aria-expanded','false')
  }
  function open() {
    menu.innerHTML = renderSubjectMenu(model,current)
    menu.hidden = false
    btn.setAttribute('aria-expanded','true')
  }

  btn.addEventListener('click',() => menu.hidden ? open() : close())
  menu.addEventListener('click',event => {
    const option = event.target?.closest?.('[data-subject]')
    if (!option) return
    const subject = model.get(option.dataset.subject)
    close()
    if (subject.status !== 'ready') notify('「'+subject.name+'」内容待补充，当前仅上线离散与组合数学')
  })
  doc.addEventListener('click',event => {
    if (!menu.hidden && !wrap.contains(event.target)) close()
  })
  doc.addEventListener('keydown',event => {
    if (event.key === 'Escape' && !menu.hidden) {
      close()
      btn.focus()
    }
  })
  return { open, close, current: () => current }
}
