import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { buildPage } from './build.mjs'

// GitHub / 开发机使用独立 Chrome 配置。未安装 Chrome 时可在本地开发服务的 /smoke 手测。
const dir = mkdtempSync(join(tmpdir(),'brainsheet-'))
try {
  const file = join(dir,'test.html')
  writeFileSync(file,buildPage({smoke:true}))
  const result = spawnSync(process.env.CHROME_BIN || 'google-chrome',
    ['--headless','--disable-gpu','--no-first-run','--user-data-dir='+join(dir,'profile'),
     '--dump-dom',pathToFileURL(file).href],{ encoding:'utf8',timeout:30000,maxBuffer:4*1024*1024 })
  if (result.error) throw result.error
  const line = result.stdout.match(/<pre data-status="(passed|failed)">([^<]*)<\/pre>/)
  if (result.status !== 0 || line?.[1] !== 'passed') {
    throw new Error(line?.[2] || '浏览器未完成检查。' + result.stderr.slice(-1000))
  }
  console.log(line[2])
} finally {
  rmSync(dir,{recursive:true,force:true,maxRetries:3})
}
