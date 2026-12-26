const FORMAT = '请提供完整的非空关系，按 R={(1,2),(2,3)} 输入，元素用非负整数。'
const positive = {
  symmetry: '满足对称性。\n每个有序对都有对应的反向有序对。',
  antisymmetry: '满足反对称性。\n没有一对不同元素同时具有正向与反向关系。',
  transitivity: '满足传递性。\n所有两步路径都能一步直达。若没有两步路径，条件也成立。'
}

export function verify(check, input) {
  const text = input.replace(/[（<〈]/g, '(').replace(/[）>〉]/g, ')').replace(/，/g, ',')
  const part = text.replace(/\s/g, '').match(/^(?:[Rr]=)?\{(.*)\}$/)
  if (!Object.hasOwn(positive,check) || /\d\s+\d/.test(text) || !part ||
      !/^\(\d+,\d+\)(,\(\d+,\d+\))*$/.test(part[1])) {
    return { kind: 'invalid', message: FORMAT }
  }
  // 保留字符串以避免大整数舍入，前导零不改变数值。
  const pairs = [...part[1].matchAll(/\((\d+),(\d+)\)/g)]
    .map(m => m.slice(1).map(x => x.replace(/^0+(?=\d)/, '')))
  const has = (a,b) => pairs.some(([x,y]) => x === a && y === b)
  const fail = message => ({ kind: 'check', holds: false, message })
  for (const [a,b] of pairs) {
    const pos = '(' + a + ',' + b + ')'
    const rev = '(' + b + ',' + a + ')'
    if (check === 'symmetry' && !has(b,a)) {
      return fail('不满足对称性。\n已有 ' + pos + '，但缺少反向的 ' + rev + '。')
    }
    if (check === 'antisymmetry' && a !== b && has(b,a)) {
      return fail('不满足反对称性。\n' + a + ' 与 ' + b + ' 不同，却同时存在 ' + pos + ' 和 ' + rev + '。')
    }
    if (check === 'transitivity') {
      for (const [c,d] of pairs) {
        if (c === b && !has(a,d)) {
          return fail('不满足传递性。\n已有 ' + pos + ' 和 ('+b+','+d+')，但缺少 ('+a+','+d+')。')
        }
      }
    }
  }
  return { kind: 'check', holds: true, message: positive[check] }
}
