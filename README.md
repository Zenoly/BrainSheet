# 会了吗 2.0

同等学力计算机备考课程原型。首页默认展示六张离散数学卡片，右侧列出五年模拟考频和易混概念。点年份色块可看定义、例子和易错点，打开“AI 解析”可按当前卡片提问。

**数据范围**　4 章、32 个考点、8 组辨析。2021 至 2025 年题数为模拟数据，教学示例尚未逐条对照指定教材。AI 使用本地短句意图分类、内容检索和有限关系校验。页面无需模型密钥。

**二元关系**　默认按目录展示 8 张章节知识卡。需要对比时，从“综合归纳”进入“五种关系性质对比”或“等价关系与偏序关系”。手机可横滑对比表。点章节卡或对比表中的一列，共用同一个知识卡详情弹窗，可切换正反例、关系图和矩阵。关闭后回到原处。专题和单个知识点可分别收藏、解析。反自反性是专题补充卡，不计入 32 个考点和考频。

**按顺序复习**　选择具体章节即可按目录顺序浏览本章全部知识点。只有“全部”提供六卡速览和随机“换一批”。点击“查看全部知识点”可按四章浏览 32 张卡，点击“返回速览”恢复刚才的六张卡。

**能力训练（A 联调版）**　从顶栏进入，当前仅开放一道对称性初测样例。选择答案或“不会”后提交，首次提交锁定，重新打开可查看选择、提交时间和解析。完整九题、教练、画像与推荐的分工见[《会了吗》一天 MVP 研发任务书](docs/COACH-MVP.md)。

## 先运行

- 收到完整交付 ZIP 后，解压并双击 `dist/index.html`。建议用近期桌面 Chrome 或 Edge。打开后看到“交集、逆否命题、树”等六张卡片即可开始。
- 从 Git 克隆后，五人开发与 CI 统一使用 **Node.js 24.24.0**，以 [`.nvmrc`](.nvmrc) 为准。项目没有第三方包，无需安装 npm 依赖。开发服务只监听本机，修改练习题库后需要重启。

macOS / Linux 使用 nvm 时，在仓库根目录首次执行 `nvm install`，每次新开终端执行 `nvm use`。Windows 使用 nvm-windows 时，在 PowerShell 执行 `nvm install (Get-Content .nvmrc -Raw).Trim()` 和 `nvm use (Get-Content .nvmrc -Raw).Trim()`。未使用版本管理器时，直接安装相同版本。

```bash
node -v
node -e "require('node:sqlite')"
npm run env:check
npm start
```

打开 [本地看板](http://127.0.0.1:8010/)。按 Ctrl+C 停止。若默认端口被占用，在 macOS 或 Linux 上运行 `PORT=8011 npm start`。Windows PowerShell 中先执行 `$env:PORT=8011`，然后执行 `npm start`。

本机服务自动创建 `local/brainsheet.db`，使用同一库的浏览器共享单人单轮训练记录。双击 HTML 时仅使用浏览器的 `brainsheet-coach-v1`，两边不互相同步。收藏仍保存在浏览器内。演示或测试可用 `BRAINSHEET_DB="$(mktemp -d)/demo.db" npm start`（macOS / Linux）隔离进度，重启复查时请复用同一数据库路径。

| 命令 | 用途 |
| --- | --- |
| `npm run env:check` | 核对当前 Node.js 完整版本、`.nvmrc`、`package.json` 及内置 SQLite。启动、测试、构建和冒烟检查都会先执行该校验 |
| `npm test` | 执行 Node 测试，包括数据、换批、收藏、解析、图解和构建检查 |
| `npm run build` | 生成或覆盖单文件离线版 `dist/index.html` |
| `npm run check` | 依次运行测试和构建，提交前使用 |
| `npm run smoke` | 启动本机 Chrome 检查离线交互，浏览器路径见[测试说明](docs/TESTING.md) |

构建物仅随本次 ZIP 提供，Git 忽略 `dist/`，避免五人反复合并同一个自动生成的大文件。每次演示前从目标提交重新构建。开发时请修改 `src/` 和 `data/`。

## 五人从哪里开始

| 角色 | 主责路径 | 领取工作 |
| --- | --- | --- |
| A 产品与集成 | `src/core/`、`scripts/`、根配置 | [A 任务卡](docs/tasks/A-core.md) |
| B 看板前端 | `src/components/`、`src/styles/` | [B 任务卡](docs/tasks/B-ui.md) |
| C 内容与考频 | `data/`、`src/content/` | [C 任务卡](docs/tasks/C-content.md) |
| D AI 与判定 | `src/ai/` | [D 任务卡](docs/tasks/D-ai.md) |
| E 测试与试用 | `tests/`、`.github/` | [E 任务卡](docs/tasks/E-qa.md) |

首次建仓请读 [GitHub 操作与合并约定](CONTRIBUTING.md)。组员从 [当天时间表](docs/TASKS.md) 选择自己的任务卡。使用 AI 编程助手时先读 [AGENTS.md](AGENTS.md)。

## 文档导航

- [产品需求与验收标准](docs/PRD.md)　涵盖正常路径、缺失输入和范围边界。
- [模块架构与 V1 迁移](docs/ARCHITECTURE.md)　说明依赖方向与离线构建。
- [接口和数据约定](docs/INTERFACE.md)　修改字段、事件或结果类型前先核对。
- [内容维护与真题核验](docs/DATA.md)　含考点清单、添加步骤和题数口径。
- [测试与发布检查](docs/TESTING.md)　含手工回归、错误复现和交接标准。
- [课堂演示脚本](docs/DEMO.md)　安排五人发言、两分钟实操和备用方案。

## 30 秒试用

选择“二元关系”，在右侧找到“反对称性”的 2023 年色块，打开后收藏。点击 AI 解析并输入 `R={(1,2),(2,1)}`，找出反例。删除最后一个数字再提交，应收到格式提示。收藏只存于本地浏览器，地址、浏览器或设备改变时可能无法沿用。
