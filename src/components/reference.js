import { escapeHtml as esc } from '#app/components/html'

export function mountReference(panel, references) {
  panel.innerHTML='<summary>参考自查 · '+references.length+' 题 · 不计分</summary>'+
    '<select aria-label="参考自查题"></select><div></div>'
  const menu=panel.querySelector('select')
  const body=panel.querySelector('div')
  const byId=new Map(references.map(t=>[t.id,t]))
  for(const t of references) menu.add(new Option(t.id.slice(0,7)+' · '+t.syllabusTitle,t.id))
  function draw() {
    const t=byId.get(menu.value)
    body.innerHTML='<p>'+esc(t.stem)+'</p>'+
      (t.sourceNote?'<p class="pb-caption">'+esc(t.sourceNote)+'</p>':'')+
      '<details><summary>查看参考答案和解题思路</summary><p>'+esc(t.answer.value)+'</p>'+
      '<p>'+esc(t.answer.explanation)+'</p>'+
      (t.figure?'<img alt="'+esc(t.id)+' 参考图" src="'+esc(t.figure)+'">':'')+'</details>'
  }
  menu.oninput=draw
  draw()
}
