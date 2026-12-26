import { initialComplete, isAvailable, retestAt } from '#app/core/attempts'

// B 只拿到当前可展示的字段。D、E 提供的计算函数在恢复或写入成功后共用同一批记录。
export function createCoach(db, progress, paint, {
  grade, getHint, buildProfile, recommend, now = Date.now
} = {}) {
  const { exercises } = db
  let records = []
  let current = null
  let selected = null
  let busy = false
  let retry = null
  let error = ''
  const recordFor = q => records.find(r => r.questionId === q.id)

  function render() {
    const time = now()
    const available = exercises.filter(q => isAvailable(q,exercises,records,time))
    const question = available.find(q => q.id === current)
    const profile = buildProfile?.(records)
    const ready = initialComplete(exercises,records)
    const state = {
      busy, error, offline:progress.offline, profile, sample:exercises.length === 1,
      total:exercises.length,
      recommendations:ready && profile ? recommend?.(profile,db.frequency,time) : undefined,
      questions:available.map(q => ({
        id:q.id, topicId:q.topicId, stage:q.stage, title:db.byId.get(q.topicId).title,
        submitted:recordFor(q)?.submittedAt != null
      })),
      pending:exercises.filter(q => q.stage === 'retest' && !available.includes(q))
        .map(q => ({topicId:q.topicId, due:retestAt(q,exercises,records)})).filter(r => r.due != null)
    }
    if (question) {
      const { id, relation, options, hints, solution } = question
      const record = recordFor(question)
      const maxHint = record?.maxHint ?? 0
      const submitted = record?.submittedAt != null
      state.question = {
        id, topicId:question.topicId, stage:question.stage, title:db.byId.get(question.topicId).title,
        relation, submitted, maxHint, submittedAt:record?.submittedAt,
        options:options.map(({id,text}) => ({id,text})),
        selected:record?.optionId ?? selected,
        canHint:!submitted && maxHint < hints.length,
        hint:maxHint ? (getHint ? getHint(question,maxHint) : hints[maxHint-1]) : null
      }
      if (submitted) {
        state.question.solution = solution
        state.question.result = grade?.(question,record.optionId)
      }
    }
    paint(state)
  }

  async function run(payload) {
    busy = true
    retry = null
    error = ''
    render()
    try {
      if (payload) {
        const saved = await progress.saveProgress(payload)
        records = records.filter(r => r.questionId !== saved.questionId).concat(saved)
      } else {
        records = await progress.loadProgress()
        const available = exercises.filter(q => isAvailable(q,exercises,records,now()))
        current = (available.find(q => recordFor(q)?.submittedAt === null) ??
          available.find(q => q.stage === 'retest' && !recordFor(q)) ??
          available.find(q => !recordFor(q)) ?? available[0])?.id
        selected = null
      }
    } catch (e) {
      const conflict = e.status === 409
      error = conflict ? e.message : payload ? '保存失败，请重试。' : '读取进度失败，请重试。'
      retry = () => run(conflict ? null : payload)
    } finally {
      busy = false
      render()
    }
  }

  function dispatch(action, value) {
    if (busy) return
    if (action === 'open') return run(null)
    if (action === 'retry') return retry?.()
    if (retry) return
    if (action === 'question') {
      const target = exercises.find(q => q.id === value)
      if (target && isAvailable(target,exercises,records,now())) {
        current = target.id
        selected = null
      }
      return render()
    }
    const q = exercises.find(q => q.id === current)
    if (!q || recordFor(q)?.submittedAt != null) return
    const maxHint = recordFor(q)?.maxHint ?? 0
    if (action === 'choose' && (value === 'skip' || q.options.some(o => o.id === value))) {
      selected = value
      render()
    } else if (action === 'hint' && maxHint < q.hints.length) {
      return run({questionId:q.id,maxHint:maxHint+1})
    } else if (action === 'submit' && selected) {
      return run({questionId:q.id,maxHint,optionId:selected})
    }
  }
  return { dispatch }
}
