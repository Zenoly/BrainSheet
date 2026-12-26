import { escapeHtml as esc } from '#app/components/html'

export function heatmap(db, chapter) {
  const { years, counts } = db.frequency
  const heading = chapter ? '知识点' : '高频前 8'
  const header = years.map(y => '<span>' + String(y).slice(-2) + '</span>').join('')
  const rows = db.heatRows(chapter).map(t => {
    const name = esc(t.title)
    const cells = counts[t.id].map((n,i) => {
      const label = name + ' · ' + years[i] + ' 年模拟 ' + n + ' 题'
      return '<button class="v' + n + '" title="' + label + '" aria-label="' + label +
        '" data-year="' + years[i] + '" data-open="' + t.id + '">' + n + '</button>'
    })
    return '<div class="row"><button data-open="' + t.id + '">' + name +
      '</button>' + cells.join('') + '</div>'
  })
  return '<div class="row"><span>' + heading + '</span>' + header + '</div>' + rows.join('')
}
