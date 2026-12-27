# 《会了么》E　推荐排序、集成验收与试用 · M3、M5、M6

建议分支 `feature/coach-qa`，B 复核交互，A 复核接口。基线为包含 `b2c94a1` 的最新 `main`。

E1 独立实现优先级，E2 准备验收数据和试用脚本，E3 主持联调。交付推荐函数、专项测试、匿名验收摘要和阻断问题。

- 开发输入包括[五年模拟考频](../../data/exams/frequency.json)、[进度测试](../../tests/coach-progress.test.js)、[验收清单](../TESTING.md)。
- 15:00 主持联调，16:00 主持匿名试用，17:30 与 A 核对同一提交。保留看板、投影、异常输入和离线回归。
- 先读[协作约定](../COACH-PARALLEL.md#contract)和[任务总表](../TASKS.md)。联调前独立测试，记录使用真实实现或测试替身的范围。

## 复制给 Codex

```text
我负责《会了么》一天 MVP 的 E 推荐与验收。请在当前 BrainSheet 仓库直接实现并测试。先看 git status，确认基于包含 b2c94a1 的最新 main，建议分支 feature/coach-qa，保留他人修改。读 AGENTS.md、README.md、docs/TASKS.md、docs/tasks/E-qa.md、docs/PRD.md、docs/COACH-PARALLEL.md 的协作约定、docs/COACH-MVP.md、docs/INTERFACE.md 第 5 节、docs/TESTING.md、src/core/coach.js、tests/coach-progress.test.js。按 .nvmrc 使用 Node.js 24.24.0，执行 npm run env:check。

只新增 src/core/priority.js、tests/coach-priority.test.js，按需新增 tests/coach-integration.test.js 和 docs/COACH-QA.md。保留 A 的测试和其他成员的专项文件。不改入口、控制器、题库、页面或 D 的模块。测试先构造画像，用现有 data/exams/frequency.json，不静态导入尚未合并的文件。源码使用 #app/ 路径且省略 .js，无外部依赖。

1. 具名导出同步纯函数 recommend(profile,frequency,now)。now 为毫秒数字，不能内部另读当前时间。D 的 profile={initialComplete,allCorrect,rows}，行是 {topicId,score,maxHint,due,initial,variant,retest}。score 为均分或 null，due 为到期毫秒或 null。阶段为 null 或 {questionId,optionId,submittedAt,maxHint,correct,score}。只看过提示时 submittedAt=null，仍可继续。frequency={isMock,years,counts}，counts 键为考点 ID，值为五年题数数组。
2. 返回 {rows,items,optional}。rows 为全部训练点的 {topicId,total,priority} 数组，total 是五年模拟题数之和。F=100×total/全库最大五年合计，priority=F×(1-score/100)。分母遍历全库，缺失或不完整数据不冒充 0，未测、缺考频或全库最大值为 0 时 priority=null。有效零题数与缺失分开，保留已练行。按原精度排序，显示最多一位小数，理由用中文并标明模拟口径。
3. items 推荐和 optional 自主巩固均为 {topicId,questionId,stage,reason} 数组。初测未完成时两组为空。先选 due 非空且 now>=due 的未交复测，再选有可用未交变式的薄弱项。到期资格独立于权重，缺权重不编造优先级。组内有分按降序，同分按稳定 topicId 升序，无分置后。初测正确且有未做变式只进 optional，已到期复测仍优先。items 最多三条，不凑满，不重复推荐已提交题。无题时保留 rows 和空数组，B 显示时间或报告。
4. 覆盖空库、全对/全错、未测、缺失、全零、并列、全库最大值在训练范围外、重复提交、已练和到期前 1 毫秒、恰好到期、复测后。验证全库最高 13，传递性和反对称性初测错、对称性对，优先级显示 100、84.6、0。传递性 P2 后变式正确，均分 30、优先级 70，转待复测，首推反对称性。
5. 执行 node --test tests/coach-priority.test.js tests/coach-progress.test.js、npm run check、npm run smoke。用独立 BRAINSHEET_DB 启动 npm start，复核 GET/PUT、失败重试、重启、冲突、首次时间和提示恢复。用 createAppServer({filename,exercises,now}) 注入临时库和时钟验证 24 小时边界。断网打开构建 HTML，查进度隔离、六卡、收藏、详情和解析。旧冒烟不覆盖训练。A 接入后另跑真实九题和全流程，核对 18 条反馈、12 条提示、推荐更新及首页变化。
6. 准备匿名试用脚本，成员本人预约并主持。记录版本、环境、耗时、误操作、预期/实际、复现与负责人。真实数据仅放 tests/results/，报告去身份化。区分已测、模拟、待联调和真实隔日待验证，未试用不编造。交付测试结果、阻断项和交接清单。不要擅自联系他人、提交、推送或发布。
```
