import { createServer } from 'node:http'
import { buildPage } from './build.mjs'

const port = Number(process.env.PORT || 8010)
createServer((req,res) => {
  const path = req.url.split('?')[0]
  if (!['/','/index.html','/smoke'].includes(path)) {
    res.writeHead(404).end()
    return
  }
  try {
    const page = buildPage({ smoke:path === '/smoke' })
    res.writeHead(200, { 'Content-Type':'text/html; charset=utf-8', 'Cache-Control':'no-store' })
    res.end(page)
  } catch (e) {
    res.writeHead(500, { 'Content-Type':'text/plain; charset=utf-8' })
    res.end(e.message)
  }
}).listen(port,'127.0.0.1', () => console.log('http://127.0.0.1:' + port + '/'))
