import { readFileSync } from 'fs'
import { createRequire } from 'module'

// 保持旧版 Node 也能执行到版本提示，再加载 24 的内置模块。
const read = path => readFileSync(new URL(path,import.meta.url),'utf8').trim()
const expected = read('../.nvmrc')
const declared = JSON.parse(read('../package.json')).engines.node

if (!/^24\.\d+\.\d+$/.test(expected) || declared !== expected) {
  console.error('请将 .nvmrc 和 package.json 的 engines.node 设为同一完整 Node.js 24 版本。')
  process.exit(1)
}
if (process.versions.node !== expected) {
  console.error(`当前是 Node.js ${process.version}，会了么需要 v${expected}。请在仓库根目录运行 nvm install ${expected} 和 nvm use ${expected}。`)
  process.exit(1)
}
try {
  createRequire(import.meta.url)('node:sqlite')
} catch {
  console.error('无法加载 node:sqlite，请检查 Node.js 安装和启动参数。')
  process.exit(1)
}
console.log(`Node.js ${process.version} 与仓库一致，node:sqlite 可用。`)
