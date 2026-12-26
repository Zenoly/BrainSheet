import { createServer } from 'node:http'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { ProgressError } from '#app/core/attempts'
import { buildPage } from './build.mjs'
import { loadData, root } from './data.mjs'
import { openProgress } from './progress.mjs'

const defaultFile = fileURLToPath(new URL('local/brainsheet.db',root))

async function readBody(req) {
  if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    throw new ProgressError(415,'请使用 application/json')
  }
  let size = 0
  const chunks = []
  for await (const chunk of req) {
    size += chunk.length
    if (size > 4096) throw new ProgressError(413,'请求过大')
    chunks.push(chunk)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString())
  } catch {
    throw new ProgressError(400,'JSON 格式错误')
  }
}

function json(res, status, data) {
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'})
  res.end(JSON.stringify(data))
}

export function createAppServer({ filename = defaultFile, now = Date.now, exercises = loadData().exercises } = {}) {
  const store = openProgress(filename)
  const server = createServer(async (req,res) => {
    const path = req.url.split('?')[0]
    res.setHeader('Cache-Control','no-store')
    if (path.startsWith('/api/')) {
      try {
        const id = path.match(/^\/api\/progress\/([a-z][a-z0-9-]*)$/)?.[1]
        if (!id && path !== '/api/progress') throw new ProgressError(404,'接口不存在')
        if (req.method !== (id ? 'PUT' : 'GET')) throw new ProgressError(405,'请求方法无效')
        const data = id ? store.save(exercises,id,await readBody(req),now) : store.all()
        json(res,200,data)
      } catch (error) {
        if (error instanceof ProgressError) json(res,error.status,{error:error.message})
        else {
          console.error(error)
          json(res,500,{error:'学习进度暂不可用，请重试'})
        }
      }
      return
    }
    if (!['/','/index.html','/smoke'].includes(path)) {
      res.writeHead(404).end()
      return
    }
    try {
      const page = buildPage({ smoke:path === '/smoke', exercises })
      res.writeHead(200, { 'Content-Type':'text/html; charset=utf-8' })
      res.end(page)
    } catch (e) {
      res.writeHead(500, { 'Content-Type':'text/plain; charset=utf-8' })
      res.end(e.message)
    }
  })
  server.on('close',store.close)
  return server
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const port = Number(process.env.PORT || 8010)
  const server = createAppServer({filename:process.env.BRAINSHEET_DB || defaultFile})
  server.listen(port,'127.0.0.1', () => console.log('http://127.0.0.1:' + server.address().port + '/'))
}
