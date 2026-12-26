# 《会了吗》开发约定

本文件适用于整个仓库。面向五人单日协作，保留 V1 的中文深色大屏、离线能力和既有演示路径。

## 开始修改

1. 读 README、docs/TASKS.md 和本角色任务卡。按 docs/COACH-MVP.md 的 M1–M6 开发，查 docs/COACH-PARALLEL.md 对齐新字段，按 docs/INTERFACE.md 第 5 节接入。docs/PRD.md 的 F01–F13 仍需回归。
2. 查看 git status 与原有修改。保留用户和其他人的工作，不批量重排无关代码或数据。
3. 在现有范围内完成实现、测试和文档，说明改动、运行的命令、结果和未验证事项。仓库操作遵循用户本次授权，交付代码不等于自动推送或发布。

## 默认修改边界

- A 管理 src/core（E 的 priority.js 除外）、scripts、package.json、架构及公共接口，负责注入教练与推荐函数。主入口负责组装，不在入口写题目或图解。
- B 管理 src/components 与 src/styles。训练视图读取 paintCoach(state) 的状态，发出 data-coach 操作，不直接访问进度存储。保持桌面六卡、章节配色、侧栏及窄屏布局。
- C 管理 data 与 src/content。以 docs/tasks/exercise-source.json 为九题底稿，运行时只使用 data/exercises.json。每题一个稳定 ID，保留旧编号。考频只能来自单独的考频文件。
- D 管理 src/ai，负责 grade、getHint 和 createProfileBuilder。分类、检索与确定性校验分开，保持 answer 的同步返回格式及离线运行。
- E 负责 src/core/priority.js 的 recommend，管理 tests、.github 和验收记录。其他人可在 tests 下添加以自身功能命名的新测试，协商后再共同编辑已有用例。

如任务确需跨模块，保持兼容并同步更新接口说明和消费者测试，在交接中列出受影响的角色。不要改写其他成员的任务文件来改变其验收条件。

## 工程约束

- Node.js 24 的完整版本以仓库根目录 `.nvmrc` 为准，开发前执行 `npm run env:check` 核对版本与内置 SQLite。原生 ESM，源码目录下的运行时导入统一使用 `#app/目录/模块名`，省略 .js。保持 package.json 和构建 import map 对应。离线 HTML 不联网。本机服务模式只使用同源进度接口。无第三方 npm 依赖。
- 不编辑 dist/index.html。修改 JS、CSS、HTML 模板或 UTF-8 JSON 后重新构建。新增样式表时同步登记 scripts/build.mjs。
- 不用数组位置、中文名称或展示顺序作主键。数据文件不包含 HTML。渲染时转义来自数据的文本，用户问题和解析结果用 textContent。
- 模拟题数必须标注。不得生成虚假的题号、教材页码、试用记录或“真题预测”。问答超出资料范围时明确提示，残缺的关系输入不得输出真假判断。
- 保留离线运行和本地收藏。不要提交密钥、真实试用者身份、原卷扫描件或构建目录。外部模型、后台和账户功能不属于本版本。
- 以中文记录业务语义，代码标识符使用英文。保持小范围提交和清晰函数边界。

## 完成检查

用临时 BRAINSHEET_DB 和独立浏览器配置验证训练，不能写真实学习记录。运行 `npm run check`。涉及交互时，使用 `npm run smoke` 或在开发服务打开 /smoke，并按 docs/TESTING.md 手测受影响场景。原看板冒烟不能代替训练验收。仅在实际执行通过后声明通过。修改数据规模、题数口径或时间间隔时，同时更新对应需求、测试及演示说明。
