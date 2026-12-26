import { createAdapter } from '#app/ai/adapters'
import { getProvider, trimBaseUrl } from '#app/ai/providers'
import { AI_DB_NAME, AI_KEY_STORE } from '#app/ai/config'

function defaultFetch(...args) {
  return globalThis.fetch(...args)
}

function requestResult(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error || new Error('IndexedDB 请求失败'))
  })
}

function transactionDone(transaction) {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onerror = () => reject(transaction.error || new Error('IndexedDB 事务失败'))
    transaction.onabort = () => reject(transaction.error || new Error('IndexedDB 事务已中止'))
  })
}

// API Key 仅写入 IndexedDB；不落到其他浏览器存储。仅本机代理厂商会把 Key 交给同源本机服务转发。
export function createKeyStore({
  indexedDB: idb = globalThis.indexedDB,
  dbName = AI_DB_NAME,
  storeName = AI_KEY_STORE,
  fetchImpl = defaultFetch,
  adapterFactory = createAdapter,
  localProxy = false,
  now = () => Date.now()
} = {}) {
  let opening = null

  function open() {
    if (!idb) return Promise.reject(new Error('当前环境不支持 IndexedDB，无法保存 API Key'))
    if (!opening) {
      opening = new Promise((resolve, reject) => {
        const request = idb.open(dbName, 1)
        request.onupgradeneeded = () => {
          const db = request.result
          if (!db.objectStoreNames.contains(storeName)) {
            db.createObjectStore(storeName, { keyPath: 'provider' })
          }
        }
        request.onsuccess = () => {
          const db = request.result
          db.onversionchange = () => {
            db.close()
            opening = null
          }
          resolve(db)
        }
        request.onerror = () => reject(request.error || new Error('无法打开 API Key 数据库'))
        request.onblocked = () => reject(new Error('API Key 数据库被其他页面占用'))
      }).catch(error => {
        opening = null
        throw error
      })
    }
    return opening
  }

  async function read(provider) {
    const db = await open()
    const transaction = db.transaction(storeName, 'readonly')
    const done = transactionDone(transaction)
    const result = await Promise.all([
      requestResult(transaction.objectStore(storeName).get(provider)),
      done
    ])
    return result[0] || null
  }

  async function readAll() {
    const db = await open()
    const transaction = db.transaction(storeName, 'readonly')
    const done = transactionDone(transaction)
    const result = await Promise.all([
      requestResult(transaction.objectStore(storeName).getAll()),
      done
    ])
    return Array.isArray(result[0]) ? result[0] : []
  }

  async function put(record) {
    const db = await open()
    const transaction = db.transaction(storeName, 'readwrite')
    const done = transactionDone(transaction)
    await Promise.all([
      requestResult(transaction.objectStore(storeName).put(record)),
      done
    ])
    return record
  }

  async function remove(provider) {
    const db = await open()
    const transaction = db.transaction(storeName, 'readwrite')
    const done = transactionDone(transaction)
    await Promise.all([
      requestResult(transaction.objectStore(storeName).delete(provider)),
      done
    ])
    return true
  }

  async function save(input = {}) {
    const providerId = String(input.provider || '').trim()
    const preset = getProvider(providerId)
    if (!preset) throw new Error('不支持的模型厂商')
    const apiKey = String(input.apiKey || '').trim()
    if (!apiKey) throw new Error('请输入 API Key')
    const record = {
      provider: providerId,
      apiKey,
      baseUrl: trimBaseUrl(input.baseUrl ?? preset.baseUrl),
      model: String(input.model ?? preset.model ?? '').trim() || preset.model || '',
      updatedAt: 0
    }
    if (!record.baseUrl) throw new Error('请填写 API 地址')
    if (!record.model) throw new Error('请填写模型名称')
    // 先确认 IndexedDB 可用，再发验证请求，避免存储不可用时白跑一次网络校验。
    await open()
    const adapter = adapterFactory({ ...preset, ...record }, { fetchImpl, localProxy })
    let models
    try {
      // 保存前只做一次轻量请求（模型列表）验证 Key，不发送用户数据或提示词。
      models = await adapter.listModels()
    } catch (error) {
      const message = String(error?.message || 'API Key 验证失败')
      throw new Error(apiKey ? message.split(apiKey).join('***') : message)
    }
    const stored = {
      ...record,
      models: Array.isArray(models) ? models.slice(0, 100) : [],
      updatedAt: now()
    }
    await put(stored)
    return stored
  }

  return { get: read, list: readAll, remove, save }
}
