# 《会了么》B　训练界面与交互 · M1–M6

建议分支 `feature/coach-ui`，A 复核。基线为包含 `b2c94a1` 的最新 `main`。

B1 复用看板入口，B2 完成答题与反馈，B3 完成同页画像、推荐、教练和报告。交付两种宽度的操作证据及失败重试复现步骤。

- 开发输入包括[当前视图](../../src/components/coach.js)、[控制器](../../src/core/coach.js)、[已登记样式](../../src/styles/coach.css)。
- 用首题验证选择与重试，给 E 提供 390×844 和 1366×768 的操作证据。保留深色六卡、章节、专题、原详情、收藏和解析。
- 先读[协作约定](../COACH-PARALLEL.md#contract)和[任务总表](../TASKS.md)。联调前独立测试，记录使用真实实现或测试替身的范围。

## 复制给 Codex

```text
我负责《会了么》一天 MVP 的 B 前端。请在当前 BrainSheet 仓库直接实现并测试。先看 git status，确认基于包含 b2c94a1 的最新 main，建议分支 feature/coach-ui，保留他人修改。读 AGENTS.md、README.md、docs/TASKS.md、docs/tasks/B-ui.md、docs/PRD.md、docs/COACH-PARALLEL.md 的协作约定、docs/COACH-MVP.md 和 docs/INTERFACE.md 第 5 节。按 .nvmrc 使用 Node.js 24.24.0，执行 npm run env:check。本次做 M1–M6 的视图，并回归原看板。

只改 src/components/coach.js、src/styles/coach.css，必要时改 src/components/shell.html 和看板组件，可新增 tests/coach-ui.test.js。阅读 src/core/app.js 和 src/core/coach.js，保持 paintCoach(state)、#coach、#coach-body 与原入口。复用已登记样式。不要改核心、题库、AI、构建或公共测试，不直接访问接口或存储。

1. 先用 sym-missing-back 跑通。用 button 的 data-coach 发 open、question、choose、hint、submit、retry，data-value 传题目 ID 或选项 ID，保留 skip“不会”。沿用 #training 独立训练页和 #coach-return 返回入口。纯视图切换留在组件内。仅 state.questions 中的题可打开，阶段按当前题 id 查列表。未选禁提交，初测与复测无提示且提交前不显示解析。变式依 canHint 逐级请求，只展示已保存的 hint。保存前不前进，busy/error 禁答，失败保留选择、允许重试。锁定后仅回看，显示 result.feedback 和 solution。标明本机 SQLite 或离线浏览器存储。
2. 在同一训练页展示三题进度、三行画像、推荐、教练和本轮报告。显示独立首答、最高提示、训练得分、五年模拟题数、优先级、理由和独立复测状态。三题交齐才推荐，全对显示“本次初测均答对”，可自主巩固。没有可练题时显示待复测时间或报告。未交用待测，复测失败用待加强。看板入口体现训练进度变化，保留其余 29 个知识点并标为暂未开放训练，补充卡与专题不计数。返回后保留原章节、批次、滚动位置与焦点。
3. D 将提供 state.profile={initialComplete,allCorrect,rows}，行有 topicId、score、maxHint、due、initial、variant、retest。阶段为 null 或 {questionId,optionId,submittedAt,maxHint,correct,score}，未交时间、分数和正确性为 null。E 将提供 state.recommendations={rows,items,optional}，rows 每行 {topicId,total,priority}，后两组每项 {topicId,questionId,stage,reason}。按 ID 关联，推荐按钮用 question 操作。结合 state.pending 的 {topicId,due} 和可用题列表判断到期，不自行判分、排名或提前开放。动态文本转义，反馈和解析用 textContent。
4. A 已接入九题，profile、recommendations、result 和当前题都可能缺失。保留单题模式，用独立测试数据模拟三题、提示、失败、报告和到期状态，不将模拟结果放进生产页。不依赖未合并模块。首次加载看板若缺画像，列给 A 做初始化。
5. 运行 npm run check、npm run smoke。用临时 BRAINSHEET_DB 启动 npm start，另测断网 HTML，在 390×844、1366×768 检查训练、返回、键盘焦点、六卡、收藏和解析。区分真实链路与模拟状态。交付修改文件、实测证据、未测项与需 A 接入的字段。不要提交、推送或发布。
```
