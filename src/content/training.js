import { ProgressError, RETEST_DELAY } from '#app/core/attempts'

// 旧进度中已接触过任一题的组保留为自由练习，避免把看过的题算成新复测。
export function stageInfo(q, path, records, now) {
  if (q.sameTaskId) {
    const siblings=q.sameTaskIds.filter(id=>id!==q.id).map(id=>records[id]).filter(Boolean)
    const prior=siblings.some(r=>r.first || r.level || r.solutionSeenAt!=null)
    const first=records[q.repeatOf]
    const start=first?.firstAttempt?.submittedAt ?? first?.first?.submittedAt
    const releaseAt=start==null ? null : Math.max(start,first.lastHelpAt??start)+RETEST_DELAY
    const locked=!!q.repeatOf && !records[q.id] && (releaseAt==null || now<releaseAt)
    return {stage:'practice',sameTaskId:q.sameTaskId,repeatOf:q.repeatOf,prior,locked,releaseAt}
  }
  if (!q.pathId) return { stage:'practice' }
  if (!path || path[q.stage] !== q.id) throw new Error('训练路径不一致 '+q.id)
  const { initial, variant, retest } = path
  if ([initial,variant,retest].some(id => {
    const r = records[id]
    return r && !r.pathStarted && (r.first || r.level)
  })) return { stage:'practice', legacy:true }
  const diagnosed = records[initial]?.stageAt != null
  const training = records[variant]?.stageAt
  const releaseAt = training == null ? null : training + RETEST_DELAY
  const done = records[retest]?.stageAt != null
  const locked = q.stage === 'variant' ? !diagnosed :
    q.stage === 'retest' && (releaseAt == null || now < releaseAt)
  const nextId = !diagnosed ? initial : training == null ? variant : !done ? retest : null
  return { stage:q.stage, pathId:path.id, locked, releaseAt, nextId, retestId:retest }
}

export function checkStage(info, body) {
  if (info.pathId && body?.action==='view') throw new ProgressError(409,'阶段题请按顺序作答')
  if (info.locked) throw new ProgressError(409,'尚未解锁，请完成前序训练并等待复测到期')
  if (info.pathId && body?.action === 'skip') throw new ProgressError(409,'分阶段训练请独立提交答案')
  if (['initial','retest'].includes(info.stage) && body?.action === 'hint')
    throw new ProgressError(409,'诊断与复测不提供提示')
}

export function profileScore(group, records) {
  const votes = new Map()
  for (const q of group) {
    const r = records[q.id]
    if (q.pathId) {
      const test = records[q.retestId]
      if (q.stage === 'variant') continue
      if (test?.stageAt != null) votes.set(q.pathId,test.stageScore)
      else if (q.stage === 'initial' && r?.stageAt != null) votes.set(q.pathId,r.stageScore)
    } else if (r?.first && !q.repeatOf) {
      if (r.firstAttempt?.phase==='exposed' && r.independentScore==null) continue
      votes.set(q.id,r.independentScore ?? r.first.score)
    }
  }
  return votes.size ? Math.round([...votes.values()].reduce((a,b)=>a+b,0)*10/votes.size)/10 : null
}
