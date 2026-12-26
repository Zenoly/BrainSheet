import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { request as httpRequest } from 'node:http'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createAppServer } from '../scripts/server.mjs'
import { buildPage } from '../scripts/build.mjs'

const PROXY_PATH = '/api/ai/alibaba-token-plan-cn'
const UPSTREAM_BASE = 'https://token-plan.cn-beijing.maas.aliyuncs.com/compatible-mode/v1'

function aiConfigOf(html) {
  const match = html.match(/<script type="application\/json" id="ai-config">([^<]+)<\/script>/)
  assert.ok(match)
  return JSON.parse(match[1])
}

function statusWithHost(url, host) {
  return new Promise((resolve, reject) => {
    const req = httpRequest(url, {
      method: 'GET',
      headers: { Authorization: 'Bearer sk-sp-proxy-secret', Host: host }
    }, res => {
      res.resume()
      resolve(res.statusCode)
    })
    req.on('error', reject)
    req.end()
  })
}

test('本机服务页面启用同源代理，离线构建默认关闭', () => {
  assert.equal(aiConfigOf(buildPage()).localProxy, false)
  assert.equal(aiConfigOf(buildPage({ localProxy: true })).localProxy, true)
})

test('本机 AI 代理只转发 Alibaba Token Plan 模型列表与流式对话，并保持 Key 不泄露', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'brain-ai-proxy-'))
  const calls = []
  const aiProxyFetch = async (url, init = {}) => {
    calls.push({ url: String(url), init })
    if (String(url) === UPSTREAM_BASE + '/models') {
      return Response.json({ data: [{ id: 'qwen3.7-plus' }, { id: 'auto' }] })
    }
    if (String(url) === UPSTREAM_BASE + '/chat/completions') {
      const body = new ReadableStream({
        start(controller) {
          const encoder = new TextEncoder()
          controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":"你好"}}]}\n\n'))
          controller.enqueue(encoder.encode('data: [DONE]\n\n'))
          controller.close()
        }
      })
      return new Response(body, {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream; charset=utf-8', 'X-Upstream-Secret': 'hidden' }
      })
    }
    throw new Error('unexpected upstream ' + url)
  }
  const server = createAppServer({ filename: join(dir, 'local', 'test.db'), aiProxyFetch })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const url = 'http://127.0.0.1:' + server.address().port
  t.after(async () => {
    if (server.listening) await new Promise(resolve => server.close(resolve))
    rmSync(dir, { recursive: true, force: true })
  })

  const models = await fetch(url + PROXY_PATH + '/models', {
    headers: {
      Authorization: 'Bearer sk-sp-proxy-secret',
      Origin: url,
      Cookie: 'should-not-forward=1'
    }
  })
  assert.equal(models.status, 200)
  assert.deepEqual(await models.json(), { data: [{ id: 'qwen3.7-plus' }, { id: 'auto' }] })
  assert.equal(calls[0].url, UPSTREAM_BASE + '/models')
  assert.equal(calls[0].init.method, 'GET')
  assert.equal(calls[0].init.headers.Authorization, 'Bearer sk-sp-proxy-secret')
  assert.equal(calls[0].init.headers.Cookie, undefined)
  assert.equal(calls[0].init.body, undefined)

  const chatBody = JSON.stringify({
    model: 'qwen3.7-plus',
    stream: true,
    messages: [{ role: 'user', content: '反对称性怎么理解？' }]
  })
  const chat = await fetch(url + PROXY_PATH + '/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer sk-sp-proxy-secret',
      'Content-Type': 'application/json; charset=utf-8',
      Origin: url
    },
    body: chatBody
  })
  assert.equal(chat.status, 200)
  assert.match(chat.headers.get('content-type'), /text\/event-stream/)
  assert.equal(chat.headers.get('x-upstream-secret'), null)
  assert.match(await chat.text(), /"content":"你好"/)
  assert.equal(calls[1].url, UPSTREAM_BASE + '/chat/completions')
  assert.equal(calls[1].init.method, 'POST')
  assert.equal(calls[1].init.headers.Authorization, 'Bearer sk-sp-proxy-secret')
  assert.equal(calls[1].init.headers['Content-Type'], 'application/json')
  assert.equal(calls[1].init.body, chatBody)
  assert.ok(!calls[1].init.body.includes('sk-sp-proxy-secret'))

  // 跨域来源或非本机 Host、未知路径、错误方法、缺 Key、错误类型与超限请求都在本机被拒绝。
  const before = calls.length
  const crossOrigin = await fetch(url + PROXY_PATH + '/models', {
    headers: { Authorization: 'Bearer sk-sp-proxy-secret', Origin: 'https://evil.example' }
  })
  assert.equal(crossOrigin.status, 403)
  assert.equal(await statusWithHost(url + PROXY_PATH + '/models', 'evil.example:8010'), 403)
  assert.equal((await fetch(url + PROXY_PATH + '/other', { headers: { Authorization: 'Bearer sk-sp-proxy-secret' } })).status, 404)
  assert.equal((await fetch(url + PROXY_PATH + '/models', { method: 'POST', headers: { Authorization: 'Bearer x' } })).status, 405)
  assert.equal((await fetch(url + PROXY_PATH + '/models')).status, 401)
  assert.equal((await fetch(url + PROXY_PATH + '/chat/completions', {
    method: 'POST', headers: { Authorization: 'Bearer sk-sp-proxy-secret', 'Content-Type': 'text/plain' }, body: '{}'
  })).status, 415)
  assert.equal((await fetch(url + PROXY_PATH + '/chat/completions', {
    method: 'POST', headers: { Authorization: 'Bearer sk-sp-proxy-secret', 'Content-Type': 'application/json' }, body: '{'
  })).status, 400)
  const tooBig = await fetch(url + PROXY_PATH + '/chat/completions', {
    method: 'POST',
    headers: { Authorization: 'Bearer sk-sp-proxy-secret', 'Content-Type': 'application/json' },
    body: JSON.stringify({ data: 'x'.repeat(1024 * 1024) })
  })
  assert.equal(tooBig.status, 413)
  assert.equal((await fetch(url + '/api/ai/unknown/models')).status, 404)
  assert.equal(calls.length, before)
})

test('本机 AI 代理透传上游错误，网络失败返回 502 且不泄露 Key', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'brain-ai-proxy-error-'))
  let mode = 'rate-limit'
  const aiProxyFetch = async () => {
    if (mode === 'rate-limit') {
      return Response.json({ error: { message: 'quota exceeded for sk-sp-secret' } }, { status: 429 })
    }
    throw new TypeError('network failed Authorization: Bearer sk-sp-secret')
  }
  const server = createAppServer({ filename: join(dir, 'test.db'), aiProxyFetch })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const url = 'http://127.0.0.1:' + server.address().port
  t.after(async () => {
    if (server.listening) await new Promise(resolve => server.close(resolve))
    rmSync(dir, { recursive: true, force: true })
  })

  const limited = await fetch(url + PROXY_PATH + '/models', {
    headers: { Authorization: 'Bearer sk-sp-secret' }
  })
  assert.equal(limited.status, 429)
  assert.match(await limited.text(), /quota exceeded/)

  mode = 'network'
  const failed = await fetch(url + PROXY_PATH + '/models', {
    headers: { Authorization: 'Bearer sk-sp-secret' }
  })
  assert.equal(failed.status, 502)
  const text = await failed.text()
  assert.match(text, /无法通过本机代理连接/)
  assert.ok(!text.includes('sk-sp-secret'))
})
