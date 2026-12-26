# 模块架构与迁移说明

## 两个入口

开发时使用 Node.js 24 执行 `npm start`。本地服务响应看板、首页、测试页和两个进度接口，刷新时重新读取页面源码、样式与知识库。练习题库在启动时读取，同一份数据用于页面和提交校验。修改练习、构建脚本或 Node 已加载模块后重启服务。交付时执行 `npm run build`，将所有运行内容写入单一 HTML。两个入口复用 scripts/build.mjs 的 buildPage。

训练由 `core/coach.js` 处理操作，`core/progress.js` 根据协议选择同源 HTTP 或离线存储。两者共用 `core/attempts.js` 的规则。仅 `scripts/progress.mjs` 引用 Node 内置 SQLite。题库随 HTML 发放，因此页面只控制答案的展示时机，不提供考试保密能力。详见[训练协议](INTERFACE.md#coach)。

## 本轮接入顺序

A 提供训练控制器和进度适配，B 替换 `paintCoach(state)` 的视图。C 将自编题底稿补齐后写入正式题库。D 在 `src/ai/coach.js` 提供判分、提示与画像，E 在 `src/core/priority.js` 提供推荐。后两者为待接入模块。A 在入口绑定题库、注入纯函数，详见[并行开发约定](COACH-PARALLEL.md#contract)和[接线示例](COACH-PARALLEL.md#integration)。

## 原看板模块

| V1 文件 | V2 路径 | 责任 |
| --- | --- | --- |
| app.js 中的事件和定时器 | src/core/app.js、board.js、storage.js | A 组装应用、处理状态、恢复收藏 |
| index.html 和 app.js 中的 HTML | src/components/shell.html、dashboard.js、cards.js、heat.js、dialog.js | B 维护页面以及弹窗 |
| style.css 与 art.js | src/styles/、src/components/icons.js、diagrams.js | B 控制章节配色、图解与断点 |
| data.js | data/knowledge/、data/pairs.json、data/exams/、src/content/catalog.js | C 维护内容、引用校验、考频排序 |
| qa.js | src/ai/samples.js、classifier.js、answer.js、relations.js | D 识别意图、检索资料和检查关系 |
| check.cjs、CSV 模板 | tests/、.github/workflows/ | E 自动回归、试用与验收 |

## 从一次点击看模块边界

```mermaid
flowchart TD
  A["点击反对称性年份格"] --> B["核心读取考点 ID 与年份"]
  B --> C["弹窗展示定义和模拟题数"]
  C --> D["输入问题或关系集合"]
  D --> E{"输入格式"}
  E -->|自然语言| F["意图分类与卡片检索"]
  E -->|关系集合| G["校验语法与逐对判断"]
  F --> H["以文本展示结果"]
  G --> H
```

- app.js 负责把依赖连接起来。board.js 只管理状态，支持注入可重复的随机数函数。storage.js 只读写收藏，不记录提问。
- B 的组件接收 db、状态和回调。弹窗调用注入的 ask，渲染层不依赖模型实现。C 和 D 不访问 document，也不写定时器。
- C 维护考点、章节、配对和年份。按稳定 ID 建索引。legacyId 仅用于旧收藏转换和同分排序。更改标题或移动记录不再错配图解。
- D 返回纯对象。关系判定先校验完整格式，再求反例。分类器不产生真假结论。E 从公开接口发起测试。
- 章节色、SVG 图解和自动化检查只属于各自的模块。新增章节需 C 注册数据，B 补充配色和图标，E 更新范围断言。

## 构建约束

构建器将 src 中所有 .js 文件登记到 import map，使用与 package.json 的 imports 相同的 `#app/…` 名称。模块源编码成 data URL，样式按指定顺序合并，JSON 嵌入不可执行的数据块。浏览器需支持 ES 模块、import map 和 dialog。使用相对路径导入会破坏独立模块的解析，测试会检查依赖。不要把服务器代码、内部资料或令牌放入 src。

## 升级与回退

《会了吗》优先读取 brainsheet-v2。若没有新记录，则依次尝试旧版 V2 的字符串收藏和 V1 的数字收藏。第一次修改收藏后只写新键。旧版记录保留，空数组代表用户主动清空。跨域或更换本地文件路径不会自动搬迁数据。回退时使用上一个通过验收的 HTML，或从目标提交重新构建。回退不会自动把 V2 收藏反向同步到 V1。
