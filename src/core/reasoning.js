import { ProgressError } from '#app/core/attempts'

// 先记录原始判断和自述。直到第二步才发候选理由，刷新时沿用本轮排列。
export function startReason(q, input, now, random=Math.random) {
  if (q.type!=='判断推理' || !['是','否'].includes(input?.verdict) ||
      typeof input.text!=='string' || !input.text.trim() || input.text.length>300)
    throw new ProgressError(400,'请选是或否，并用不超过 300 字说明理由')
  const order=q.options.map(o=>o.id)
  for (let i=order.length-1;i>0;i--) {
    const j=Math.floor(random()*(i+1))
    const tmp=order[i]
    order[i]=order[j]
    order[j]=tmp
  }
  return {reason:{verdict:input.verdict,text:input.text.trim(),at:now},order}
}

export function gradeReason(q,record,input,grade) {
  const {order,reason,level}=record
  if (!reason || !order) throw new ProgressError(409,'请先独立判断并提交自己的理由')
  if (typeof input!=='string' || !/^[ABC]$/i.test(input)) throw new ProgressError(400,'请先选择理由')
  const display=input.toUpperCase()
  const key=order['ABC'.indexOf(display)]
  const result=grade(q,key,level)
  const verdictRight=reason.verdict===q.options.find(o=>o.id===q.answer.value).text[0]
  const reasonRight=result.right
  const right=verdictRight && reasonRight
  const explanation=reasonRight ? '' : q.feedback.wrong[key].replace(/^结论(?:有误。|正确，但(?:理由不成立|依据有误)。)/,'')
  const message=(verdictRight?'结论正确':'结论有误')+'，'+(reasonRight?'所选理由正确。':'所选理由有误。')+explanation
  const errorIds=verdictRight?result.errorIds:[...new Set([...result.errorIds,'ERR04'])]
  return {...result,input:display,verdictRight,reasonRight,right,score:right?result.score:0,message,errorIds}
}

export function reasonView(q, record) {
  if (!record.order) return {solution:q.solution,choices:record.result||record.viewing?q.options:[]}
  const choices=record.order.map((id,i)=>({
    id:'ABC'[i], text:q.options.find(o=>o.id===id).text.slice(2)
  }))
  const answer='ABC'[record.order.indexOf(q.answer.value)]
  const verdict=q.options.find(o=>o.id===q.answer.value).text[0]
  return {choices,solution:verdict+'，理由 '+answer+'。'+q.answer.explanation}
}
