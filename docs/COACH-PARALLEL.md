# 《会了吗》B、C、D、E 并行开发任务与 Codex 提示词

适用基线为 [`b2c94a1`](https://github.com/kisum9/BrainSheet/commit/b2c94a1) 及包含该提交的后续版本。按[一天 MVP 研发任务书](COACH-MVP.md)验收。**点击下表自己的任务卡，复制其中的完整代码块给 Codex。** 在[任务总表](TASKS.md)查看时间和复核人。

| 角色 | 09:30–12:00 独立完成 | 13:00–15:00 交给谁 | 建议分支 |
| --- | --- | --- | --- |
| [B 训练界面](tasks/B-ui.md) | 用现有单题入口跑选择、提交、重试和返回 | 给 A、E 演示画像、推荐、教练、报告及两种宽度 | `feature/coach-ui` |
| [C 九题内容](tasks/C-content.md) | 保留首题，核对九题 ID、选项与答案 | 与 D 复核 18 条错选反馈、12 条提示、9 套思路，交 A、E | `feature/coach-content` |
| [D 判分与画像](tasks/D-ai.md) | 用首题和测试数据交付判分、提示、三阶段记录样例 | 给 A、B、E 交付画像构造函数及状态变化测试 | `feature/coach-ai` |
| [E 推荐与验收](tasks/E-qa.md) | 用约定画像和现有模拟考频实现排序，准备验收环境 | 给 A、B 交付推荐结果，15:00 主持联调 | `feature/coach-qa` |

## 开工与文件边界

1. 在各自的克隆或独立工作树中检查 `git status`。工作区干净时先执行 `git switch main` 和 `git pull --ff-only origin main`，再用 `git switch -c 分支名` 建分支。已有分支直接复用，保留本地修改。用 `git merge-base --is-ancestor b2c94a1 HEAD` 核对基线，退出码 0 表示包含。
2. 按 [README](../README.md#先运行) 切换到 `.nvmrc` 指定的 Node.js 24.24.0，运行 `npm run env:check`。本机服务测试使用独立的 `BRAINSHEET_DB`，重启复查沿用同一路径。浏览器用独立配置。不要把测试进度写入真实学习库。
3. 只修改本角色任务卡列出的文件。A 负责 `scripts/`、配置、`src/core/app.js`、`src/core/coach.js`、`src/core/attempts.js`、`src/core/progress.js` 和公共文档。E 独立拥有新增的 `src/core/priority.js`。各角色的专项测试使用不同文件名。跨角色问题先给出复现和期望字段。
4. 每人可用本角色的测试数据独立开工。不要在生产代码导入其他分支尚未创建的模块，也不要把测试数据放入 `src/`。构建器会把其中全部 JS 打进离线页。C 使用仓库内的[九题审校底稿](tasks/exercise-source.json)，其他角色可据此生成测试输入。正式题库只读 `data/exercises.json`，构建不依赖底稿或本地 CSV。

## A 已提供什么

- [进度与 DOM 协议](INTERFACE.md#coach)已实现。训练入口、`#coach`、`#coach-body`、样式登记、题库构建、保存及恢复可直接使用。当前 [题库](../data/exercises.json) 只有 `sym-missing-back`。初测样例选 B，提交后锁定。完整九题由 C 补齐。
- [控制器](../src/core/coach.js)将 `state` 交给 `paintCoach(state)`。当前题是 `state.question`，阶段从 `state.questions.find(x => x.id === state.question?.id)?.stage` 获取。列表只含已开放的题，包括已提交可回看的题。刚打开时当前题可能为空。
- [存储适配](../src/core/progress.js)提供 `createProgress(exercises)` 返回的异步方法。记录为 `{questionId,optionId,maxHint,submittedAt}`。仅请求提示时 `optionId` 和 `submittedAt` 均为 null。首次提交后时间为毫秒值。作答用选项 ID，明确放弃用 `skip`。服务端和离线版共用 [开放与锁定规则](../src/core/attempts.js)。
- [入口](../src/core/app.js)接受 `mount(data,services)`，当前构建只调用 `mount(data)`。现阶段 `state.profile`、`state.recommendations`、`question.result` 可能缺失。先用测试替身验收本模块，合并后由 A 注入真实实现。

<a id="contract" name="contract"></a>

## 本轮新增的协作约定

以下字段是为并行开发补齐的约定，尚待 D、E 实现。B、D、E 以同一份结构写测试。函数全部同步，数据只读。

| 交付方 | 接口 | 消费者 |
| --- | --- | --- |
| C | `data/exercises.json` 沿用首题字段和初测、变式、复测的 `initial / variant / retest` 枚举 | A 构建，D 判分，E 复核 |
| D | `#app/ai/coach` 导出 `grade(question,optionId)`、`getHint(question,level)`、`createProfileBuilder(exercises)` | A 绑定题库，B 读取结果 |
| D | `createProfileBuilder(exercises)` 返回 `buildProfile(records)`，输出 `{initialComplete,allCorrect,rows}` | A 原样调用，B 展示，E 排序 |
| E | `#app/core/priority` 导出 `recommend(profile,frequency,now)`，输出 `{rows,items,optional}` | A 初测完成后调用，B 展示 |

**判分和画像**　`grade` 返回 `{status,correct,feedback}`。状态为 `correct / wrong / skip / invalid`，对应 `correct` 为 true、false、false、null。无效输入不计分。合法提示返回一条纯文本，其他请求返回 null。只有三题初测已提交且全部正确才令 `allCorrect` 为 true。

每个考点一行。下例为传递性初测错、变式 P2 后正确的测试数据，时间从测试时钟起算。无对应题时该阶段为 null，有题未交时保留 questionId，optionId、submittedAt、correct、score 均为 null。只看过提示也保留 maxHint，未取提示时为 0。行级 score 是已提交题均分，空集为 null。due 是变式首次提交时间加 86,400,000 毫秒，未交变式为 null。复测是否通过只看复测自身。

```js
const row = {
  topicId: 'transitivity', score: 30, maxHint: 2, due: 86402000,
  initial: {questionId:'trans-chain', optionId:'A', submittedAt:1000, maxHint:0, correct:false, score:0},
  variant: {questionId:'trans-shortcut', optionId:'B', submittedAt:2000, maxHint:2, correct:true, score:60},
  retest: {questionId:'trans-reordered', optionId:null, submittedAt:null, maxHint:0, correct:null, score:null}
}
```

**推荐结果**　`rows` 包含全部训练点的 `{topicId,total,priority}`，total 为五年模拟题数之和。缺失的数值用 null。推荐 `items` 和自主巩固 `optional` 的每项均为 `{topicId,questionId,stage,reason}`，reason 为中文纯文本。按 topicId 连接画像和权重，按 questionId 打开题目。优先级计算和排序使用未舍入值，页面至多显示一位小数。上例在 `now=86401999` 时保留优先级 70，不能推荐复测。再过 1 毫秒，未提交的 `trans-reordered` 进入到期组。

<a id="integration" name="integration"></a>

## A 的合并与联调清单

1. 先接 C 的九题并重启服务，再接 D 与 E 的独立模块，B 的兼容视图可单独合入。核对各分支未覆盖控制器、接口说明或他人测试。D、E 文件均就绪后，由 A 在 `src/core/app.js` 内组装，保留现有服务注入能力。下例是待实现的接线示意。

```js
import { grade, getHint, createProfileBuilder } from '#app/ai/coach'
import { recommend } from '#app/core/priority'

// 在 mount 里创建 db 后，替换原 createCoach 调用
const coach = createCoach(db, createProgress(db.exercises), paintCoach, {
  grade, getHint, buildProfile: createProfileBuilder(db.exercises), recommend, ...services
})
```

2. 当前首次打开训练才加载记录。A 与 B 核对首页摘要在保存后和刷新后都能恢复，需要时由 A 在挂载后调用控制器的 `dispatch('open')` 预读记录，弹窗仍由用户点击时打开。不可影响看板首屏或在读取失败时静默换存储。
3. 15:00 由 E 主持。新库把对称性答对、反对称性和传递性答错，检查第三题提交前无推荐。传递性使用 P2 后刷新，再正确提交。核对 30 分、优先级 70、反对称性升至首位，关闭后看首页变化。再验证重启恢复、到期前后、复测失败、全对自主巩固和无题报告。
4. 16:00 冻结功能。17:30 A、E 对同一提交执行 `npm run check`、`npm run smoke` 和本机、离线训练回归。18:00 交付构建物和验收摘要。SQLite 核心路径未通过时标受限。真实试用与真实隔日表现单列，未测如实记录。
