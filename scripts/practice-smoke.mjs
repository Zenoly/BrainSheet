// 专用自测页面，只对内存数据库和临时离线文件写入。
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { execFile } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { promisify } from 'node:util'
import { once } from 'node:events'
import { createAppServer } from './server.mjs'
import { buildPage } from './build.mjs'
import assert from 'node:assert/strict'

async function checkPractice() {
  const one = s => document.querySelector(s)
  const click = s => one(s).click()
  const check = (v,label) => { if (!v) throw Error(label) }
  function recite() {
    click('nav [data-mode="recite"]')
    check(one('#recite-dialog').open && one('.recite-card'),'打开知识背诵')
    const reveal = one('[data-recite-reveal]')
    if (reveal) reveal.click()
    check(one('.recite-card.is-open'),'展开知识点')
    click('[data-recite-close]')
    check(!one('#recite-dialog').open,'退出背诵')
  }
  const find = n => {
    const search=one('#pb-search')
    search.value=n
    search.dispatchEvent(new Event('input'))
  }
  const ready = async () => {
    for (let i=0;i<150;i++) {
      if (one('#pb-search') && !one('#practice').inert) return
      await new Promise(r=>setTimeout(r,20))
    }
    throw Error('题库加载超时 '+one('#practice')?.textContent.slice(0,60))
  }
  const act = async name => {
    click('[data-pb="'+name+'"]')
    await ready()
    check(!one('#pb-notice').textContent,'保存失败 '+one('#pb-notice').textContent)
  }
  try {
    if (!location.hash) {
      recite()
      check(!one('#dashboard').hidden,'背诵返回看板')
      click('nav [data-coach="open"]')
    }
    await ready()
    check(!one('#coach').hidden && !one('#coach-body'),'题库入口')
    check(one('#pb-found').textContent==='598 道题','题数')
    const state = one('#pb-state')
    state.value='trial'
    state.dispatchEvent(new Event('input'))
    check(one('#pb-found').textContent==='293 道题','优先试练')
    click('[data-pb="reset"]')
    find('QB00682')
    recite()
    check(location.hash === '#training' && !one('#coach').hidden && one('#pb-search').value === 'QB00682','背诵返回训练')
    if (location.search==='?restore') {
      check(one('#pb-card').textContent.includes('首答 0 分'),'首分恢复')
      check(one('.pb-result').textContent.includes('回答正确'),'重做恢复')
      check(one('#pb-score').textContent.includes('50 分'),'均分恢复')
    } else {
      check(one('#pb-count').textContent.includes('0 / 598'),'起始进度')
      await act('hint')
      check(document.querySelectorAll('.pb-tip').length===1,'逐级提示')
      click('.pb-choice[data-id="C"]')
      recite()
      check(one('.pb-choice[data-id="C"]').getAttribute('aria-pressed') === 'true' && one('.pb-tip'),'保留选择和提示')
      await act('submit')
      check(one('.pb-result').textContent.includes('结论正确'),'错因')
      await act('retry')
      click('.pb-choice[data-id="A"]')
      await act('submit')
      check(one('#pb-card').textContent.includes('首答 0 分'),'首答锁定')
      check(one('#pb-stages').textContent.includes('提示后作答 0/1') && one('#pb-stages').textContent.includes('即时订正 1/1'),'分阶段记录')
      find('QB00299')
      const box=one('#pb-answer')
      box.value='3628800，28800'
      box.dispatchEvent(new Event('input'))
      recite()
      check(one('#pb-answer').value === '3628800，28800','保留填空草稿')
      await act('submit')
      check(one('#pb-score').textContent.includes('50 分'),'均分')
      click('#coach-return')
    }
    document.body.textContent='PRACTICE_PASS'
  } catch(e) { document.body.textContent='PRACTICE_FAIL '+e.message }
}

const dir=mkdtempSync(join(tmpdir(),'practice-ui-'))
const server=createAppServer({filename:':memory:'})
const inject=html=>html.replace('</body>',()=>'<script type="module">('+checkPractice.toString()+')()</script></body>')
server.prependListener('request',(req,res)=>{
  if (!req.url.startsWith('/api/')) {
    const end=res.end.bind(res)
    res.end=html=>end(inject(html))
  }
})
try {
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const url='http://127.0.0.1:'+server.address().port+'/'
  const file=join(dir,'practice.html')
  writeFileSync(file,inject(buildPage()))
  for (const [index,page] of [url,url+'?restore#training',pathToFileURL(file).href].entries()) {
    const {stdout}=await promisify(execFile)(process.env.CHROME_BIN || 'google-chrome',[
      '--headless','--disable-gpu','--no-first-run','--user-data-dir='+join(dir,'chrome'+index),
      '--virtual-time-budget=6000','--dump-dom',page
    ],{encoding:'utf8',timeout:30000,maxBuffer:8*1024*1024,windowsHide:true})
    const text=stdout.match(/<body[^>]*>([^<]*)/)?.[1] || ''
    assert.equal(text.trim(),'PRACTICE_PASS','场景 '+index+' '+text.slice(0,200))
    console.log(['正式服务交互','新浏览器恢复','单文件离线练习'][index]+'通过')
  }
} finally {
  server.close()
  rmSync(dir,{recursive:true,force:true,maxRetries:3})
}
