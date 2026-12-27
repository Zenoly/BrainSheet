# 《会了么》C　九题题库与内容核验 · M1、M3、M4

建议分支 `feature/coach-content`，D 复核。基线为包含 `b2c94a1` 的最新 `main`。

C1 复用已共享的首题，C2 完成九题及错误反馈，C3 补齐提示与解析。交付题库、独立校验及待 D 复核的内容。下表来自现有自编题表，可用于核对版本。

| topicId | initial | variant | retest |
| --- | --- | --- | --- |
| symmetry | sym-missing-back | sym-loop | sym-partial |
| antisymmetry | anti-loop | anti-conflict | anti-two-loops |
| transitivity | trans-chain | trans-shortcut | trans-reordered |

- 开发输入包括[九题审校底稿](exercise-source.json)、[正式题库](../../data/exercises.json)、[内容规则](../DATA.md)。
- 先核对九题及 18 条错选反馈，再补 12 条提示、9 套思路。底稿不进离线页。保持旧 ID、四章 32 个考点、8 组辨析与五年模拟口径。
- 先读[协作约定](../COACH-PARALLEL.md#contract)和[任务总表](../TASKS.md)。联调前独立测试，记录使用真实实现或测试替身的范围。

## 复制给 Codex

```text
我负责《会了么》一天 MVP 的 C 内容。请在当前 BrainSheet 仓库直接实现并测试。先看 git status，确认基于包含 b2c94a1 的最新 main，建议分支 feature/coach-content，保留他人修改。读 AGENTS.md、README.md、docs/TASKS.md、docs/tasks/C-content.md、docs/PRD.md、docs/COACH-PARALLEL.md 的协作约定、docs/COACH-MVP.md、docs/INTERFACE.md 第 5 节、scripts/data.mjs、data/exercises.json。按 .nvmrc 使用 Node.js 24.24.0，执行 npm run env:check。

只改 data/exercises.json 和新增 tests/coach-content.test.js，必要时在 src/content/ 增加独立校验。不要改 scripts、页面、AI、原有测试、知识库和模拟考频。保持原 4 章、32 个考点、8 组辨析。不要依赖尚未合并的 D 模块。

1. 以 docs/tasks/exercise-source.json 为自编题底稿，按题目 ID 与现有首题合并，补全其余八题。底稿已转为三个英文阶段，尚缺提示和标准思路。保留底稿用于核对，运行时只读 data/exercises.json，不读取 docs/ 或 local/。保留样例 sym-missing-back 的 ID、选项含义和正确项 B，原有进度和 A 测试依赖它。
2. 以现有 JSON 数组为模板，每题含 id、topicId、stage、relation、options、correctOptionId、hints、solution。初测、变式、复测分别对应 initial、variant、retest。symmetry、antisymmetry、transitivity 各三阶段各一题。沿用题表英文 ID，选项为 {id,text,feedback}，用稳定的 A/B/C，正确项 feedback 可空，保留值 skip 不能写入选项。核对九个答案和 18 条针对具体误区的错选反馈。
3. 每道变式写 4 条递进提示，依次为条件、方法、关键步骤、完整解析，共 12 条。其余题 hints=[]。每题 solution 只写一套标准思路，P4 与其一致。用纯文本，不加 HTML、教材页码或考试预测。考频只读 data/exams/frequency.json，保留模拟标识。
4. 在新测试中检查覆盖矩阵、唯一 ID、选项引用、反馈和提示数量、乱序稳定性。调用已有 #app/ai/relations 的 verify(topicId,relation) 核实关系真假，再逐题核对正确理由和错因，尤其“结论相同但理由错误”的选项。冲突列明原题和依据，交 D 复核。
5. 运行 node --test tests/coach-content.test.js、npm run check，重启开发服务后用临时库检查题库加载。交付九题 ID、答案、核验结果、待复核清单和未测项，告知 A、D、E 可用的题库版本。不要提交、推送或发布。
```
