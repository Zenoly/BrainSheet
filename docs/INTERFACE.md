# V2.0 接口约定

当前接口全部为同进程的 JavaScript 调用和事件。模块间传递的字符串为纯文本，引用用英文 ID，展示用中文标题。新增可选字段保持旧调用方能正常运行。字段重命名或改变同步返回方式时，由 A 先组织兼容层及联调用例。

## 1　内容接口（C 提供，A、B、D 使用）

`loadData()` 从磁盘读取 UTF-8 JSON，合并为 `{chapters,opening,defaultPair,topics,pairs,frequency,properties}`。构建和浏览器均使用 `createCatalog(data)`，结构错误会抛出含“知识库校验失败”的异常。文件缺失或 JSON 语法错误由 Node 报错。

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
