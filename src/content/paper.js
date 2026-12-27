// 仅拼装模拟卷清单。答案和评分留在判题端。
export function buildPaper(bank, families, blueprint, random = Math.random) {
  const blocked = new Set(families.filter(f=>f.kind==='相同任务').flatMap(f=>f.ids))
  const available = bank.filter(q=>q.stage==='practice' && !q.trialHold && !q.pendingReview && !blocked.has(q.id))
  const questions = [], used = new Set()
  for (const [section,slots] of Object.entries(blueprint.sections)) {
    for (const [difficulty,count] of Object.entries(slots)) {
      const pool = available.filter(q => q.syllabusId.startsWith(section+'-') && q.difficulty===difficulty)
      for (let i=0;i<count;i++) {
        const fresh = pool.filter(q=>!used.has(q.knowledgeId))
        const choices = fresh.length ? fresh : pool
        if (!choices.length) throw Error('题量不足 '+section+' '+difficulty)
        const q = choices[Math.floor(random()*choices.length)]
        if (q.points !== blueprint.points[difficulty]) throw Error('分值不符 '+q.id)
        pool.splice(pool.indexOf(q),1)
        used.add(q.knowledgeId)
        questions.push({ id:q.id, knowledgeId:q.knowledgeId, type:q.type, difficulty, points:q.points })
      }
    }
  }
  const total = questions.reduce((sum,q)=>sum+q.points,0)
  if (total!==blueprint.total) throw Error('卷面总分不符')
  return { isMock:true, minutes:blueprint.minutes, total, questions }
}
