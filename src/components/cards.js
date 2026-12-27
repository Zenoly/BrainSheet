import { icon, palette } from '#app/components/icons'
import { escapeHtml as esc } from '#app/components/html'
import { draw } from '#app/components/diagrams'

export function badge(db, chapter) {
  return '<span class="ch">' + icon(palette[chapter].icon,16) + esc(db.groups.get(chapter).name) + '</span>'
}

export function bookmark(t, saved) {
  const active = saved.has(t.id)
  const label = (active ? '取消收藏' : '收藏') + esc(t.title)
  return '<button class="save ' + (active ? 'yes' : '') + '" aria-pressed="' + active +
    '" data-save="' + t.id + '" title="' + label + '" aria-label="' + label + '">' +
    icon('save',20,active) + '</button>'
}

export function card(db, t, saved) {
  return [
    '<article class="tile" style="--accent:' + palette[t.chapter].color + '">',
    '<div class="top">', badge(db,t.chapter), t.code ? '<small class="course-code">'+esc(t.code)+'</small>' : '', bookmark(t,saved), '</div>',
    '<h3><button data-open="' + t.id + '">' + esc(t.title) + '</button></h3>',
    '<p>' + esc(t.definition) + '</p>', draw(t),
    '<div class="bottom"><button data-ai="' + t.id + '">' + icon('ai',17) + 'AI 解析</button>',
    t.code ? '<button data-open-coach="1" data-value="'+esc(t.id)+'">训练与自查</button>' : '',
    '<button data-open="' + t.id + '">查看详情</button></div></article>'
  ].join('')
}

export function compare(db, pair, extended = false) {
  const sides = [[pair.left, pair.leftNote], [pair.right, pair.rightNote]]
  const info = sides.map(([id,note]) =>
    '<div><b>' + esc(db.byId.get(id).title) + '</b><p>' + esc(note) + '</p></div>').join('')
  const body = '<div class="duo">' + info + '</div><div class="hint"><strong>辨析</strong>' +
    esc(pair.tip) + '</div>'
  if (!extended) return body
  const buttons = sides.map(([id]) => '<button data-open="' + id + '">' +
    esc(db.byId.get(id).title) + '</button>').join('')
  return '<article class="tile pairtile">' + badge(db,pair.chapter) + body +
    '<div class="bottom">' + buttons + '</div></article>'
}
