# 会了吗 2.0

同等学力计算机备考课程原型。首页默认展示六张离散数学卡片，右侧列出五年模拟考频和易混概念。点年份色块可看定义、例子和易错点，打开“AI 解析”可按当前卡片提问；配置模型 Key 后，在“AI 实时解析”页输入问题并点击“解析”，会在本地解析结果下方追加一段围绕当前知识点、直接对比和易混内容的 AI 轻解析。

**数据范围**　4 章、32 个考点、8 组辨析。2021 至 2025 年题数为模拟数据，教学示例尚未逐条对照指定教材。AI 使用本地短句意图分类、内容检索和有限关系校验。页面无需模型密钥。

**二元关系**　默认按目录展示 8 张章节知识卡。需要对比时，从“综合归纳”进入“五种关系性质对比”或“等价关系与偏序关系”。手机可横滑对比表。点章节卡或对比表中的一列，共用同一个知识卡详情弹窗，可切换正反例、关系图和矩阵。关闭后回到原处。专题和单个知识点可分别收藏、解析。反自反性是专题补充卡，不计入 32 个考点和考频。

**按顺序复习**　选择具体章节即可按目录顺序浏览本章全部知识点。只有“全部”提供六卡速览和随机“换一批”。点击“查看全部知识点”可按四章浏览 32 张卡，点击“返回速览”恢复刚才的六张卡。

**能力训练**　打开 [能力训练](http://127.0.0.1:8010/#training)，在「考纲背诵与自查」浏览 72 项考纲卡，或按难度、阶段、历史错因筛选 598 道训练题。默认打开 241 道「优先试练」候选，重置可查看全库。构建同时输出 dist/trial.html，独立试练版使用单独的进度键，全部 241 道均可直接作答。选择「初测」开始三阶段训练。33 组各含一题初测、一题四级提示变式和一题延迟 24 小时开放的独立复测。其余 499 题保留自由练习和同题复习。完整口径见[题库说明](docs/DATA.md)。

**模型配置与 AI 轻解析**　点击页面右上角用户图标，在“模型配置”中选择厂商、粘贴 API Key、填写 API 地址与模型名称并验证保存；配置只保存在本机 IndexedDB。模型配置页只管理模型参数，不包含聊天框。知识点详情只保留原“AI 解析”入口，不再额外显示“AI 详解”按钮；打开后保留原“AI 实时解析”页面，点击常见问题按钮只会把问题填入输入框并显示离线本地回答；输入问题或点击快捷问题后再点“解析”，会先立即给出本地意图分类、卡片检索或关系校验结果，若已保存模型配置，再以当前知识点上下文流式追加一段简洁的 AI 轻解析。关系校验、格式残缺、空输入和越界问题不调用模型，打开页面时也不会自动请求模型。模型适配层统一支持 OpenAI Chat Completions 兼容厂商，并单独适配 Anthropic；原 AI 详解弹窗、Agent 循环与 Skill 引擎仍保留在代码中，当前界面不再提供额外入口。Alibaba Token Plan（中国站）不允许浏览器跨域直连，因此仅在通过 `npm start` 打开页面时自动走同源 `/api/ai/alibaba-token-plan-cn` 本机转发；离线双击 `dist/index.html` 时该厂商不可用，可改用百炼按量付费或自定义 CORS 网关。详见 [AI Agent 与 SKILL 运行时](docs/AI-AGENT.md)。

## 历史 MVP 分工（九题已停用）

先按[协作指南](CONTRIBUTING.md)同步最新 `main` 并创建角色分支。打开下方任务卡，将其中的完整提示词复制给 Codex。A 已接入 C 的九题和 D 的判分、提示与画像计算。

| 任务卡与 Codex 提示词 | 主要修改范围 | 本轮交付 |
| --- | --- | --- |
| [B 训练界面](docs/tasks/B-ui.md) | `src/components/`、`src/styles/` | 初测、画像、推荐、教练和报告 |
| [C 九题内容](docs/tasks/C-content.md) | `data/exercises.json` | 用[九题底稿](docs/tasks/exercise-source.json)补全练习、错因、提示和解析 |
| [D 判分与画像](docs/tasks/D-ai.md) | `src/ai/coach.js` | 判分、提示、训练得分和复测状态 |
| [E 推荐与验收](docs/tasks/E-qa.md) | `src/core/priority.js`、`tests/` | 排序、复测优先、回归与试用 |
| [A 产品与集成](docs/tasks/A-core.md) | `scripts/`、核心与公共接口 | 接入各模块、核对首页恢复和离线包 |

[任务总表和时间安排](docs/TASKS.md) · [一天 MVP 研发任务书](docs/COACH-MVP.md) · [并行开发与接口样例](docs/COACH-PARALLEL.md) · [Codex 开发约定](AGENTS.md)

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

本机服务自动创建 `local/brainsheet.db`，使用同一库的浏览器共享单人训练记录。双击 HTML 时仅使用浏览器的 `brainsheet-practice-v1`，两边不互相同步。收藏仍保存在浏览器内。本机服务还提供 Alibaba Token Plan（中国站）的同源模型代理，只在浏览器页面与固定阿里云网关之间转发 `/models` 与 `/chat/completions`，不记录或落盘 API Key。演示或测试可用 `BRAINSHEET_DB="$(mktemp -d)/demo.db" npm start`（macOS / Linux）隔离进度，重启复查时请复用同一数据库路径。

| 命令 | 用途 |
| --- | --- |
| `npm run env:check` | 核对当前 Node.js 完整版本、`.nvmrc`、`package.json` 及内置 SQLite。启动、测试、构建和冒烟检查都会先执行该校验 |
| `npm test` | 执行 Node 测试，包括数据、换批、收藏、解析、图解和构建检查 |
| `npm run build` | 生成或覆盖单文件离线版 `dist/index.html` |
| `npm run check` | 依次运行测试和构建，提交前使用 |
| `npm run smoke` | 启动本机 Chrome 检查离线交互，浏览器路径见[测试说明](docs/TESTING.md) |

从源码运行 `npm run build` 生成离线文件。Git 忽略 `dist/`，避免五人反复合并同一个自动生成的大文件。每次演示前从目标提交重新构建。开发时请修改 `src/` 和 `data/`。

## 文档导航

- [产品需求与验收标准](docs/PRD.md)　涵盖正常路径、缺失输入和范围边界。
- [模块架构与 V1 迁移](docs/ARCHITECTURE.md)　说明依赖方向与离线构建。
- [接口和数据约定](docs/INTERFACE.md)　修改字段、事件或结果类型前先核对。
- [训练题库与考频口径](docs/DATA.md)　含考点清单、添加步骤和题数口径。
- [测试与发布检查](docs/TESTING.md)　含训练、进度与看板回归及交接标准。
- [AI Agent 与 SKILL 运行时](docs/AI-AGENT.md)　含多厂商模型配置适配、IndexedDB KeyStore、CDN Skill 热更新与 MCP 工具协议。
- [课堂演示脚本](docs/DEMO.md)　安排五人发言、两分钟实操和备用方案。

## 30 秒试用

点击“能力训练”，按题号或知识点搜索。首次答对按 P0 至 P4 依次得 100、80、60、40、20 分，跳过或错误得 0 分。重做保留首答分数。真实试用请用临时数据库或独立浏览器配置。

选择“二元关系”，在右侧找到“反对称性”的 2023 年色块，打开后收藏。点击 AI 解析并输入 `R={(1,2),(2,1)}`，找出反例。删除最后一个数字再提交，应收到格式提示。在右上角“模型配置”中保存模型后，在同一“AI 实时解析”页输入问题并点击“解析”，可在本地解析结果下方看到围绕反对称性、对称性和五种关系性质的 AI 轻解析。收藏只存于本地浏览器，地址、浏览器或设备改变时可能无法沿用。
