# V2.0 接口约定

看板沿用同进程的 JavaScript 调用和事件，训练新增[本机进度接口](#coach)。模块间传递的字符串为纯文本，引用用英文 ID，展示用中文标题。新增可选字段保持旧调用方能正常运行。字段重命名或改变同步返回方式时，由 A 先组织兼容层及联调用例。

## 1　内容接口（C 提供，A、B、D 使用）

`loadData()` 从磁盘读取 UTF-8 JSON，合并为 `{chapters,opening,defaultPair,topics,pairs,frequency,properties,exercises}`。构建和浏览器均使用 `createCatalog(data)`，结构错误会抛出含“知识库校验失败”的异常。文件缺失或 JSON 语法错误由 Node 报错。

| 字段 | 类型和约束 | 用途 |
| --- | --- | --- |
| chapters | {id,name}[] | 决定章节顺序及 data/knowledge/ 文件名 |
| opening / defaultPair | 长度 6 的唯一 ID 数组、有效配对 ID | 决定首次展示顺序和侧栏内容 |
| topics[].id / legacyId | 以小写字母开头的英文、数字和短横线 ID，旧编号为唯一非负整数或 null | 客户端关联、V1 收藏兼容 |
| chapter / title | 有效章节 ID、唯一非空标题 | 筛选与问句指代 |
| definition / formula / explanation / example / pitfall | 五个非空字符串 | 定义、公式或图注、理解思路、例子、易错点 |
| diagram / check | 图解键或 formula，检验键为 symmetry、antisymmetry、transitivity 或 null | 绘图和关系输入能力 |
| pairId | 同章配对 ID 或 null | 可以是直接对比项，也可以仅作关联阅读 |
| pairs[] | {id,chapter,left,right,leftNote,rightNote,tip} | 左右项为不同的同章考点 ID，均须反向引用本配对 |
| frequency | {isMock:true,years:number[],counts:Record<string,number[]>} | 五个严格递增年份，按相同顺序保存 0–3 的整数。每个考点都必须有一行 |

示例调用可在仓库根目录执行。

```bash
node --input-type=module -e "import {loadData} from './scripts/data.mjs'; import {createCatalog} from '#app/content/catalog'; console.log(createCatalog(loadData()).byId.get('antisymmetry'))"
```

返回对象保留输入字段并补充以下只读约定。byId、groups、links 分别是考点、章节和辨析的 Map。legacy 为旧数字到新 ID 的 Map。ids 按首屏优先去重排序。heatRows(null) 返回总榜前八，heatRows(chapter) 返回该章所有条目。pairsFor(null) 返回所有辨析，指定章节则在章内筛选。

### 二元关系专题

`data/properties.json` 的 items 以考点 ID 关联五种性质。每项有 graphRule、matrixRule 两条判据和 positive、negative 两个示例。每个示例的 edges 是底集合 {1,2,3} 上的不重复有序对数组，reason 为纯文本说明。图、矩阵、关系列表共用 edges，矩阵行是起点，列是终点。

`types` 为等价关系和偏序关系提供同结构示例。`summaries` 的每项包含 id、chapter、title、members、tip。members 按列顺序引用至少两个不同的示例 ID。tip 是记忆规律。supplement 提供补充卡反自反性（irreflexivity）。

`createCatalog` 的 `db.properties` 索引五种性质，`db.examples` 合并 items 与 types，`db.summaries` 索引专题。`db.byId` 包含正式考点与补充卡，`db.entries` 另含专题，供收藏和解析使用。topics、ids、考频仍限 32 个考点。旧输入省略 properties 时无专题入口，详情沿用普通图解。

## 2　核心与渲染（A 与 B）

`createBoard(db, saved = new Set(), rng = Math.random)` 创建单个控制器，rng 的取值范围为 [0,1)。state 由核心持有，组件只读。mode 为 board、pairs、saved 之一。chapter 为 null 或章节 ID。summary 为 null 或当前专题 ID。pair 是当前辨析 ID。saved 是 Set。pool 和 visible 分别为候选队列和展示列表。看板只手动换批，每秒仅更新顶部时钟。

| 操作 | 调用 | 结果 |
| --- | --- | --- |
| 顶栏和章节 | select(mode, chapter = null, pair = null) | 知识看板选章时 showAll 为 true，visible 按章内 topics 顺序展示全部考点。选择全部时 showAll 为 false，恢复初始速览。失配的模式、章节或配对抛错 |
| 手动换批 | rotate(true)、rotate() | 前者打乱当前屏外卡片并优先选取，后者按队列顺序将首批移至队尾。仅 board 且 chapter 为 null 的速览模式生效 |
| 查看全部知识点 | toggleAll() | 仅 board 且 chapter 为 null 时可切换 showAll。展开时 visible 按 chapters 和章内 topics 顺序列出全部匹配 ID，保留 pool。收起后取原队列前六张。离开 board 清除 showAll |
| 综合归纳 | setSummary(id)、setSummary(null)、paintStudy(db,state) | 从收藏进入所属章节，章内进入或返回仅切换主区，保留列表与侧栏。切换章节或模式清除 summary |
| 收藏 | toggleSaved(id)、persist(state.saved) | 切换内存状态后写存储，写入失败返回 false，不撤销当前选择 |
| 侧栏 | nextPair() | 只切换当前章节内的辨析，不影响卡片 |
| 渲染 | render(db,state)、paintGrid(db,state)、paintPair(db,state)、clock() | 首次或切换视图完整渲染，换卡、换辨析时局部渲染；每秒调用 clock() 仅更新顶部时钟 |
| 弹窗 | showDialog(db,saved,{id,year?,ai?},ask) | 章节卡和对比列共用详情，year 是可选年份字符串，ai 为布尔值，ask(id,q) 同步返回。正反例和图示选择仅在当前弹窗内保留，重新打开默认正例和图矩阵对照 |

### DOM 操作契约

| 元素或属性 | 数据 | 负责人 |
| --- | --- | --- |
| data-mode、data-ch | 模式名、章节 ID，空字符串表示全部 | B 生成，A 处理 |
| data-open、data-year | 考点 ID 和可选年份，0 题可点 | B 生成，A 路由 |
| data-ai、data-save、data-pair | 前两者接受考点或专题 ID，后者接受配对 ID | B 生成，A 路由 |
| #all-topics、#shuffle、#cycle、#full | 切换完整列表、手动换批、换辨析、切换全屏。仅看板的“全部”展示 #control，展开时隐藏 #shuffle | B 保留标识，A 绑定 |
| data-summary、data-back | 专题 ID、返回章节 | B 生成，A 路由 |
| data-example、data-figure | positive 或 negative，both、graph 或 matrix | B 在详情弹窗内处理 |
| #detail、#ask、#question、#result、data-q | 模态框、问题表单、输入框、文本答案和快捷问题 | B 处理，E 验收 |

## 3　解析接口（D 提供，A 注入 B）

`answer(db, topicId, input)` 返回 `{kind, message, holds?}`。topicId 可为专题 ID，此时只检索专题内的知识点，检验具体关系需进入对应知识卡。kind 为 definition、method、example、pitfall、compare、check、invalid 或 unknown。message 为可显示中文文本。仅 check 含布尔值 holds。无效输入和资料不足均不产生真假值。

```js
const result = answer(db, 'antisymmetry', 'R={(1,2),(2,1)}')
// result.kind 为 'check'，result.holds 为 false
// result.message 指出具体冲突的两个有序对
```

关系输入可省略 R=，保留花括号，至少一对非负整数。程序接受中文圆括号和逗号。前导零按同一数字处理。超过 100 个 UTF-16 代码单元或残缺格式返回 invalid。不得将 message 作为 HTML 插入。模型只选择已知字段，用户不应把输出当作任意数学命题的判定。

## 4　构建与测试（A 与 E）

`buildPage({smoke:false})` 返回完整 HTML 文本。开启 smoke 后额外注入 tests/browser-smoke.js。页面顶部的 pre 以 data-status=passed 或 failed 报告结果。常规产物不含该脚本。开发服务提供 /、/index.html 和 /smoke，不向外暴露本地目录。

<a id="coach" name="coach"></a>

## 5　能力训练（M1–M6）

### 题库与构建（C、A）

`data/exercises.json` 是数组。当前提供对称性初测 `sym-missing-back` 作为联调样例，C 依据[九题底稿](tasks/exercise-source.json)在同一文件补齐其余八题，运行时不引用底稿。练习与正式考点分开计数，考频仍只读 `data/exams/frequency.json`。

- `id` 为全库唯一的英文小写字母开头的稳定 ID，后续可含小写字母、数字或短横线。更换题目版本需换 ID。旧版本进度保留在存储中，读取到页面时过滤。
- `topicId` 引用带关系检验能力的考点。`stage` 用 `initial`、`variant`、`retest` 分别表示初测、变式、复测。每个考点同阶段至多一题。
- `relation` 是关系字符串，如 `{(1,2),(2,1),(2,3)}`。`options` 含三个 `{id,text,feedback}` 对象，选项 ID 在题内唯一。样例使用 A、B、C，顺序不影响 ID。错选反馈必填。`correctOptionId` 指向正确项，保留值 `skip` 表示用户明确选择“不会”。
- `hints` 为按 P1 至 P4 排列的四条非空字符串，初测和复测为空数组。`solution` 为一套标准思路。所有文字使用纯文本。构建校验结构，C、D 负责语义核对。

### 进度（A、E）

`createProgress(exercises)` 在 `#app/core/progress` 中提供异步的 `loadProgress()`、`saveProgress(record)` 和布尔值 `offline`。仅 `file:` 使用独立的 localStorage 键 `brainsheet-coach-v1`。本机页面使用同源 HTTP，失败时不切换存储。SQLite 数据库由服务启动时自动创建，默认在被忽略的 `local/brainsheet.db`，可用环境变量 `BRAINSHEET_DB` 指定测试路径。

| 请求 | 成功响应 |
| --- | --- |
| `GET /api/progress` | 200，记录数组，空库返回 `[]`，不依赖顺序 |
| `PUT /api/progress/:questionId` | 200，返回该题最终存储的单条记录，相同请求重试保留原时间 |

`saveProgress` 接收 `{questionId,maxHint,optionId?}`，将题目 ID 移入 URL，正文仅发 JSON，使用 `Content-Type: application/json`。请求和响应示例如下。

```js
const {loadProgress, saveProgress} = createProgress(db.exercises)
await loadProgress()
await saveProgress({questionId:'sym-missing-back', maxHint:0, optionId:'B'})
// 返回 {questionId:'sym-missing-back', maxHint:0, optionId:'B', submittedAt:毫秒时间戳}
```

- 变式请求提示时省略 `optionId`，首次写 `maxHint:1`，每次只允许增加一级。返回的 `optionId`、`submittedAt` 均为 null。提交必须携带已保存的最高等级，无提示时传 0。未提交的选择只留在页面内。
- 完成全部初测才开放变式。同考点变式首次提交后满 86,400,000 毫秒才开放复测，含边界。提交时间由本机服务或离线浏览器生成。服务端以写事务检查与更新每题唯一记录，不接受分数、提交时间等额外字段。
- 错误响应为 `{error:中文消息}`。400 表示无效 JSON、字段、选项或提示范围，404 表示未知题目或路径，405 表示方法不符，409 表示已锁定、尚未开放或提示进度冲突，413 表示请求体超过 4096 字节，415 表示类型不符，500 表示服务端读写失败。遇到冲突重新读取，其他失败保留操作供重试。

### 页面与计算（B、D、E）

见[画像和推荐字段约定](COACH-PARALLEL.md#contract)及 [A 的接线示例](COACH-PARALLEL.md#integration)。以下描述为当前单题版已支持的调用方式。

A 的 `createCoach(db,progress,paint,services)` 管理选择、忙碌、锁定、重试及恢复。B 可替换 `src/components/coach.js` 中的 `paintCoach(state)` 和已登记的 `src/styles/coach.css`。保留 `#coach` 弹窗、`#coach-body` 容器，关闭弹窗不重置看板。按钮由 `app.js` 委托给 `dispatch(action,value)`。

| 按钮 data-coach | data-value | 行为 |
| --- | --- | --- |
| open | 无 | 打开并读取，优先恢复已请求提示的未提交题 |
| question | questionId | 打开可用题或回看已提交题 |
| choose | optionId 或 skip | 只更新选择 |
| hint / submit | 无 | 请求下一级提示或保存首答，成功后才显示提示或解析 |
| retry | 无 | 重试原请求，发生冲突时重读 |

`state` 含 `busy,error,offline,sample,questions,question,pending,profile,recommendations`。列表 `questions` 仅包含可打开的题，每项为 `{id,stage,title,submitted}`。当前题的阶段通过 id 在列表中查找。`pending` 按考点给出 `{topicId,due}`。当前题可能为空，有题时提供题目 ID、考点 ID、标题、关系、选项 ID 与文字、`selected,submitted,submittedAt,maxHint,canHint,hint`。只有提交成功后才提供 `solution,result`。B 在忙碌或失败时禁用答题操作，允许关闭和失败重试。

后续在 `mount(data,services)` 注入 D 的 `grade(question,optionId)`、`getHint(question,level)`、`buildProfile(records)` 和 E 的 `recommend(profile,frequency,now)`。前两者分别返回含 `feedback` 的结果和提示文本。D 导出 `createProfileBuilder(exercises)`，A 调用它获取只接收 records 的画像函数。推荐仅在初测全部提交后调用，接收原始模拟考频对象和毫秒时间戳。E 单独维护 `src/core/priority.js`。当前样例仅展示已选项和题库解析，未接入这些业务实现。原 `answer` 保持同步。

### 推荐排序（E）

`#app/core/priority` 导出同步纯函数 `recommend(profile,frequency,now)`，不读存储、不取当前时间。`profile` 为 D 的 `buildProfile(records)` 结果，`frequency` 为原始模拟考频，`now` 为毫秒时间戳，非法时抛错。返回 `{rows,items,optional}`。

- `rows` 覆盖全部训练点，每项为 `{topicId,total,priority}`。`total` 是五年模拟题数之和；考频缺失为 `null`，有效零题为 `0`。`F = 100 × total ÷ 全库最大五年合计`，`priority = F × (1 − score/100)`。分母遍历全库全部考点；未测、缺考频或全库最大值为 0 时 `priority` 为 `null`，不冒充 0。
- `items` 与 `optional` 每项为 `{topicId,questionId,stage,reason}`，`reason` 为中文纯文本并标注模拟口径。初测未完成时两组为空。先取 `due` 非空、`now >= due` 且复测未提交的考点，再取初测错误且变式未提交的薄弱项；初测正确的考点只进 `optional`。组内按未舍入的 `priority` 降序，同分按 `topicId` 升序，无分置后。`items` 最多三条，不凑满，已提交题不重复推荐。
- 页面在 `src/components/recommendations.js` 渲染右侧“待掌握知识点”。`#recommend` 容器默认展示前三项，`#recommend-toggle` 展开为全部 32 个考点并把列表限制在原高度内滚动，因此左侧知识卡高度不变。推荐项带 `data-coach="question"` 与 `data-value=questionId`，同时带 `data-open-coach` 让 `app.js` 打开训练弹窗；未开放考点使用 `data-open=topicId` 打开考点详情。
- `app.js` 以 `{ recommend, ...services }` 注入控制器，并在挂载后调用 `dispatch('open')` 预读记录，使首页摘要在保存与刷新后一致。A 接入 D 的 `buildProfile` 后，同一份画像同时供控制器和首页使用；未注入时只声明训练点“待测”，不推算掌握度。

### 复验（E）

用 Node.js 24 执行 `node --test tests/coach-progress.test.js`。测试通过 `createAppServer({filename,exercises,now})` 注入临时库、测试题和时钟，监听本机随机端口。写失败用临时库触发器模拟。另用独立数据库运行 `npm start`，从顶栏提交样例，重启同一数据库后核对选择和时间。再用独立浏览器配置断网打开构建文件，检查收藏和训练独立恢复。完整九题、实际隔日复测和真实试用按[任务书](COACH-MVP.md)另验。
