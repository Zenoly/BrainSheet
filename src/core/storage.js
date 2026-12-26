const KEY = 'brainsheet-v2'

// 不覆盖 V1 数字编号。V2 一旦写过空数组，也不再导回已取消的旧收藏。
export function loadSaved(db, getStorage = () => window.localStorage) {
  try {
    const store = getStorage()
    const current = store.getItem(KEY) ?? store.getItem('radar-v2')
    const raw = JSON.parse(current ?? store.getItem('radar-v1') ?? '[]')
    const ids = current === null ? raw.map(n => db.legacy.get(n)) : raw
    return new Set(ids.filter(id => db.entries.has(id)))
  } catch {
    return new Set()
  }
}

export function persist(saved, getStorage = () => window.localStorage) {
  try {
    getStorage().setItem(KEY, JSON.stringify([...saved]))
    return true
  } catch {
    return false
  }
}
