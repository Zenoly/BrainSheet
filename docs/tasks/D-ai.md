# 《会了吗》D　判分、提示和能力画像 · M1、M2、M4、M5

建议分支 `feature/coach-ai`，C 复核。基线为包含 `b2c94a1` 的最新 `main`。

D1 完成判分和误区反馈，D2 给出状态样例，D3 汇总画像并与 C 交叉复核。交付可注入的同步函数与单元测试。

- 开发输入包括[关系校验](../../src/ai/relations.js)、[记录与到期规则](../../src/core/attempts.js)、[画像示例](../COACH-PARALLEL.md#contract)。
- 先交函数与测试样例给 A、B、E，待 C 合入后再核验完整九题。保留同步问答、越界拒答和残缺输入保护。
- 先读[协作约定](../COACH-PARALLEL.md#contract)和[任务总表](../TASKS.md)。联调前独立测试，记录使用真实实现或测试替身的范围。

## 复制给 Codex

```text
我负责《会了吗》一天 MVP 的 D 教练。请在当前 BrainSheet 仓库直接实现并测试。先看 git status，确认基于包含 b2c94a1 的最新 main，建议分支 feature/coach-ai，保留他人修改。读 AGENTS.md、README.md、docs/TASKS.md、docs/tasks/D-ai.md、docs/PRD.md、docs/COACH-PARALLEL.md 的协作约定、docs/COACH-MVP.md、docs/INTERFACE.md 第 5 节、src/core/coach.js、src/core/attempts.js、src/ai/relations.js 和首题 JSON。按 .nvmrc 使用 Node.js 24.24.0，执行 npm run env:check。

新增 src/ai/coach.js 和 tests/coach-ai.test.js，必要时仅在 src/ai/ 内拆分。使用 #app/ 路径且省略 .js。保留 answer(db,topicId,input) 的同步行为。无网络、DOM、存储、计时器、外部模型或新依赖。不改题库、控制器、入口、推荐、公共测试。A 负责接入，先用首题和测试文件里的独立题目完成开发。

1. 具名导出同步 grade(question,optionId)，返回 {status,correct,feedback}。正确、错误、明确放弃、非法分别用 correct/wrong/skip/invalid，correct 对应 true/false/false/null。按稳定 ID 与 correctOptionId 判分，错选取该选项 feedback。用 #app/ai/relations 的 verify(question.topicId,question.relation) 核验关系结论，不能仅凭满足或不满足判选项正确。非法选项、残缺关系、无效答案引用不输出真假判断、不计分。原题语义疑点列给 C。
2. 具名导出 getHint(question,level)，仅 variant 整数 1–4 返回对应一条纯文本，其余返回 null。逐级保存和锁定由 A 控制。初测和复测提交前不提供解析，变式仅在已请求 P4 时提前提供完整解析。
3. 具名导出 createProfileBuilder(exercises)，返回同步函数 buildProfile(records) 以适配 A 只传 records 的调用。记录为 {questionId,optionId,maxHint,submittedAt}，时间为毫秒。按 ID 关联，忽略旧题、无效输入，重复记录不重复计分，首答锁定，不改入参。输出 {initialComplete,allCorrect,rows}，三个考点初测都交才完成，全部独立正确才 allCorrect。每行 {topicId,score,maxHint,due,initial,variant,retest}。无对应题的阶段为 null，有题则为 {questionId,optionId,submittedAt,maxHint,correct,score}。未交时选项、时间、正确性和分数均为 null，只看过提示仍保留等级。行级 maxHint 是本考点最高提示，默认 0。due 为变式首次提交时间加 #app/core/attempts 导出的 RETEST_DELAY，否则 null。仅 retest 自身决定独立复测表现，未通过或 skip 为待加强。
4. 独立正确 100，P1–P4 后正确 80/60/40/20，错误或 skip 为 0。行级 score 只平均已提交的有效阶段，空集为 null，保留原精度。初测错、变式 P2 后正确时均分为 30，不能标为独立复测通过。无需计算考频权重、排序或读取系统时钟。
5. 测空库、部分完成、三题全对/全错、非法与 skip、提示边界与恢复、乱序去重、P2、复测成败。运行 node --test tests/coach-ai.test.js tests/ai.test.js 和 npm run check。交付函数导入示例、三阶段输入输出样例、测试结果和需 C 复核的题。可从 docs/tasks/exercise-source.json 核对九题答案，正式题库合并前请标明使用的是测试数据。不要提交、推送或发布。
```
