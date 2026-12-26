const KEY = 'brainsheet-v2'
const RECITE_KEY = 'brainsheet-recite-v1'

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

export function loadRecite(getStorage = () => window.localStorage) {
  try {
    const raw = JSON.parse(getStorage().getItem(RECITE_KEY) ?? 'null')
    if (!raw || typeof raw !== 'object') return null
    return raw
  } catch {
    return null
  }
}

export function persistRecite(data, getStorage = () => window.localStorage) {
  try {
    getStorage().setItem(RECITE_KEY, JSON.stringify(data))
    return true
  } catch {
    return false
  }
}
