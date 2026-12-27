import { escapeHtml as esc } from '#app/components/html'

export function createSubjectModel(data) {
  const list = Array.isArray(data?.subjects) ? data.subjects : []
  const groups = Array.isArray(data?.groups) ? data.groups : []
  const byId = new Map(list.map(item => [item.id,item]))
  const defaultId = byId.has(data?.default) ? data.default : list[0]?.id
  if (!defaultId) throw new Error('学科清单不能为空')
  return {
    list, groups, byId, defaultId,
    get: id => byId.get(id) ?? byId.get(defaultId)
  }
}

export function renderSubjectMenu(model, currentId) {
  const groups = model.groups.map(group => {
    const items = model.list.filter(s => s.group === group.id)
    if (!items.length) return ''
    return '<div class="subject-group" role="group" aria-label="'+esc(group.name)+'">'+
      '<div class="subject-group-head">'+esc(group.name)+'<small>'+esc(group.note)+'</small></div>'+
      items.map(s => '<button type="button" role="menuitemradio" aria-checked="'+(s.id === currentId)+'" '+
        'class="subject-option'+(s.id === currentId ? ' on' : '')+'" data-subject="'+esc(s.id)+'">'+
        '<span>'+esc(s.name)+'</span>'+
        '<small class="subject-tag '+(s.status === 'ready' ? 'ready' : '')+'">'+
        (s.status === 'ready' ? '已上线' : '待补充')+'</small></button>').join('')+'</div>'
  }).join('')
  return '<div class="subject-menu-head">切换学科<small>同等学力计算机</small></div>'+groups
}
