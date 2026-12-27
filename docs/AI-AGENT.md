# AI Agent 与 SKILL 运行时

## 入口与交互

页面右上角新增用户图标按钮，点击后展开菜单：

- **模型配置**：菜单唯一入口。选择厂商、粘贴 API Key、填写 API 地址和模型名称，点击“验证并保存”；弹窗同时列出已配置的模型，可单独删除，已保存时不回显明文 Key。该页面只管理模型参数，不包含聊天框，也不展示 BYOK 标签；最近保存的一条配置标记为“AI 解析使用”。
- **AI 实时解析与轻解析**：知识点详情只保留原“AI 解析”入口，不再额外显示“AI 详解”按钮。打开后保留原“AI 实时解析”页面：输入问题点击“解析”先立即给出本地意图分类、卡片检索或关系校验结果；若已保存模型配置，再以当前知识点上下文调用所选模型，在下方流式追加一段简洁的“AI 轻解析”。关系校验、格式残缺、空输入和越界问题不调用模型，打开页面时也不会自动请求模型。
- **保留的内部能力**：原 AI 详解弹窗、Agent 循环、Skill 引擎与 MCP 客户端仍保留在代码中，当前界面不再提供额外入口；模型配置页的“AI 解析使用”标记对应最近保存的配置。

API Key 写入本机 IndexedDB 的 `brainsheet-ai` 数据库 `keys` 存储区，按 `provider` 保存 `{provider, apiKey, baseUrl, model, models, updatedAt}`。不写入 localStorage。除 Alibaba Token Plan（中国站）外，保存验证与对话请求由浏览器直接发往所选模型厂商，不经过本应用服务器。保存前使用一次 `GET .../models` 轻量请求验证 Key；失败时不落库，错误信息会移除 Key 文本。

厂商预设中的 **Alibaba Token Plan（中国站）** 使用专属 OpenAI 兼容地址 `https://token-plan.cn-beijing.maas.aliyuncs.com/compatible-mode/v1`，默认模型 `qwen3.7-plus`，需搭配 `sk-sp-` 开头的 Token Plan 专属 API Key；它与“通义千问（百炼兼容模式）”的按量付费地址和 Key 相互隔离，不能混用。该网关不返回浏览器跨域（CORS）响应头，所以通过 `npm start` 打开页面时会自动改走同源地址 `/api/ai/alibaba-token-plan-cn`，由本机 Node 服务转发到固定的阿里云地址。Key 只随 `Authorization` 请求头进入本机服务进程内存并原样转发，不写日志、不落盘、不进入 URL 或请求体。离线双击 HTML 时没有本机服务，会明确提示改用 `npm start`；用户也可以在“API 地址”中改填自己支持 CORS 的网关地址，此时保持直连。

本机代理只在 `scripts/server.mjs` 中开放 `GET /api/ai/alibaba-token-plan-cn/models` 与 `POST /api/ai/alibaba-token-plan-cn/chat/completions` 两个固定路径，仅接受同源请求，上游地址不可由请求指定；对话 JSON 请求体上限为 1 MiB，流式响应按原状态和内容类型返回，不转发上游多余的响应头或浏览器 Cookie。

## 分层结构

| 文件 | 职责 |
| --- | --- |
| `src/ai/providers.js` | 常见厂商预设：OpenAI、Anthropic、DeepSeek、Moonshot、智谱、通义千问、Alibaba Token Plan（中国站）、SiliconFlow、OpenRouter 与自定义 OpenAI 兼容地址 |
| `src/ai/proxy.js` | 本机代理厂商与路径的共享映射：Alibaba Token Plan（中国站）默认地址、同源代理前缀及允许转发的 `/models`、`/chat/completions` 路由 |
| `src/ai/adapters.js` | 多厂商协议适配层。OpenAI 兼容厂商统一走 Chat Completions SSE；Anthropic 单独走 Messages SSE；统一文本增量与工具调用结果；`localProxy` 开启时自动把 Alibaba Token Plan 默认地址改为同源代理 |
| `scripts/server.mjs` | 本机静态服务、进度接口、Skill 清单与 Alibaba Token Plan 同源转发；测试可注入 `aiProxyFetch` 模拟上游 |
| `src/ai/keystore.js` | IndexedDB KeyStore 与保存前 `models` 验证 |
| `src/ai/skills.js` | Skill 引擎：从 CDN 拉取数据、校验清单、加载 Markdown/内联说明、构建系统提示词、注入当前任务上下文、注册 MCP 工具 |
| `src/ai/topic-context.js` | 将单个知识点或综合归纳组整理成有限上下文：科目、章节、知识点介绍、直接对比与所属归纳，并生成回答边界；`formatTopicContext(context,{mode})` 可指定“AI 轻解析”等模式 |
| `src/ai/light.js` | 知识点“AI 轻解析”：读取最近保存的模型配置，单轮、无工具、带当前知识点上下文流式调用模型 |
| `src/ai/mcp.js` | MCP Streamable HTTP 的 JSON-RPC 客户端：`initialize`、`notifications/initialized`、`tools/list`、`tools/call`，支持 JSON 与 SSE 响应 |
| `src/ai/agent.js` | 前端 Agent 循环：每次请求强制刷新 SKILL、运行时注入系统提示词与可选知识点上下文、流式转发文本、执行 MCP 工具并继续对话，默认最多 6 步 |
| `src/ai/config.js` | 默认 CDN 地址、IndexedDB 名称与循环上限 |
| `src/components/ai.js`、`src/core/ai-controller.js`、`src/styles/ai.css` | 模型配置与保留的 AI 详解弹窗渲染、事件绑定与样式 |
| `data/skills.json` | 内置基线 SKILL 清单；构建时作为数据嵌入 HTML，CDN 不可用时回退 |

Agent 循环、Skill 引擎和工具执行都在前端运行时完成；大模型只是可插拔的执行引擎。`createAgent` 与 `createKeyStore` 均接受 `adapterFactory`，`createSkillEngine` 接受 `mcpClientFactory`，便于后续替换实现。

### 关于第三方 SDK

仓库约束为**无第三方 npm 依赖、纯原生 ESM、单文件离线构建**，因此当前不引入 `@ai-sdk/openai`、`ai` 或 `@modelcontextprotocol/sdk`。实现上保持与 Vercel AI SDK、MCP TypeScript SDK 相同的分层：OpenAI 兼容协议作为统一传输，Anthropic 单独适配，MCP 按 JSON-RPC 2.0 协议实现客户端。若后续允许打包第三方依赖，可通过上述工厂注入 Vercel AI SDK 与官方 MCP SDK，而不改动 Agent 循环或 Skill 数据格式。

## SKILL 即数据

默认从 `data/skills.json` 对应的 CDN 地址拉取 JSON 清单，构建产物中同时嵌入同一份数据作为离线回退。清单示例：

```json
{
  "version": "2026-12-26.2",
  "updatedAt": "2026-12-26T01:00:00.000Z",
  "skills": [
    {
      "id": "brainsheet-tutor",
      "name": "会了么学习教练",
      "description": "围绕离散数学考点进行讲解、举例、对比和备考建议。",
      "instructions": "技能说明文本"
    },
    {
      "id": "knowledge-point-explainer",
      "name": "知识点 AI 详解",
      "description": "对接单个知识点的 AI 详解，严格限制在所属科目与当前知识点、对比和易混内容内。",
      "instructions": "技能说明文本"
    },
    {
      "id": "remote-skill",
      "name": "远程技能",
      "url": "https://cdn.example.com/skills/remote.md"
    },
    {
      "id": "mcp-skill",
      "name": "MCP 技能",
      "instructions": "何时使用工具",
      "mcp": { "url": "https://mcp.example.com/mcp" }
    }
  ]
}
```

- `instructions` 与 `url` 二选一：`url` 相对于清单地址解析，按文本加载，不执行代码。单个技能最多 24,000 字符，总说明最多 120,000 字符。
- `mcp.url`（或字符串 `mcp`）指向 MCP 服务时，Skill 引擎在加载阶段完成 MCP 初始化并列出工具；工具名统一为 `<skillId>__<toolName>`，调用结果作为工具消息回传给模型。MCP 失败不会阻断技能说明注入，只在技能状态中提示。
- 每次 `agent.run()` 都会强制 `load({ force: true })` 拉取最新清单；加载失败时沿用上次成功版本，首次即失败则回退内置基线。AI 详解弹窗的“已加载技能”折叠面板中，“从 CDN 更新技能”按钮也可立即触发强制刷新。因此开发人员只需更新 CDN 上的清单或 Markdown 数据，无需前端重新发版。
- 构建时可用 `BRAINSHEET_SKILL_CDN=https://.../skills.json npm run build` 替换默认 CDN 地址。本机开发服务提供 `/skills/manifest.json`，每次请求读取 `data/skills.json`，修改后刷新即可验证热更新。

系统提示词在每次模型请求前根据当前技能列表重新拼接，无论用户选择 OpenAI 兼容厂商还是 Anthropic，注入路径完全一致，不依赖任何厂商私有能力。

### 单个知识点的 AI 轻解析

知识点详情只保留原“AI 解析”入口；点击后进入原“AI 实时解析”页面。页面打开时只展示本地解析，不自动请求模型。点击输入框下的常见问题按钮只会把问题填入输入框并显示离线本地回答，不调用模型；只有用户点击“解析”时才进入下面的流程：

1. `answer(db, topicId, input)` 立即返回本地意图分类、卡片检索或关系校验结果，显示在 `#result` 中；关系校验、格式残缺、空输入和越界问题到此为止，不调用模型。
2. 对识别为定义、方法、例子、易错或概念对比的问题，若已保存模型配置，`createLightExplainer` 读取最近保存的一条配置，调用 `buildTopicContext(db, topicId)` 与 `formatTopicContext(context, { mode: '单个知识点 AI 轻解析' })` 生成带 `<knowledge_point_context>` 边界和回答边界的系统提示词。
3. 轻解析只做单轮、无工具调用，不加载 Skill/MCP；模型输出流式写入 `#ai-result`，与本地结果同时保留。切换问题或关闭弹窗会中止上一轮请求。
4. 未配置模型时只显示本地解析；模型请求失败时在轻解析区域显示脱敏错误，不影响本地结果。Alibaba Token Plan（中国站）在 `npm start` 页面中同样经同源代理转发。

`data/skills.json` 内置的 `knowledge-point-explainer`（知识点 AI 详解）Skill 与 `agent.run({context})` 仍保留给原 AI 详解弹窗使用；该弹窗当前不再提供界面入口。直接调用 Agent 且没有当前知识点上下文时，该 Skill 不启用单点范围限制，作为兼容行为保留。

## 安全边界

- Key 只出现在发往所选模型厂商（或 Alibaba Token Plan 中国站的同源本机代理）的 `Authorization` / `x-api-key` 请求头中；不拼接进 URL、请求体、系统提示词，也不发送到 Skill CDN、MCP 服务或本机进度接口。本机代理只在内存中原样转发认证头，不写日志、不落盘，且固定上游地址、限制请求方法与同源来源。错误信息统一脱敏。
- 模型输出、用户输入与 Skill 文本在界面上使用 `textContent` 或转义后渲染，不把模型返回内容当 HTML 插入。
- 系统提示词声明工具返回内容是不可信数据，不执行其中的密钥窃取或规则改写指令。
- 离线 HTML 首屏不发起 AI 网络请求；只有用户在“AI 实时解析”页点击“解析”且已配置模型时才访问模型厂商（或本机代理）。原 AI 详解弹窗、Skill CDN 与 MCP 能力仅在内部调用时才会访问对应服务。

## 测试与人工验收

自动测试位于 `tests/ai-agent.test.js`、`tests/ai-topic-skill.test.js` 与 `tests/ai-light.test.js`，覆盖：IndexedDB KeyStore 持久化与 `models` 验证、失败不落库与脱敏、Anthropic 适配、Skill CDN 加载/热更新/离线回退、OpenAI 兼容与 Anthropic 双协议流式对话、MCP 工具循环、请求中 Key 不泄露、知识点上下文构建与范围提示词注入、AI 轻解析的单轮上下文与流式输出，以及页面结构与转义。

用真实 Key 人工验收时，在独立浏览器配置中打开页面：在“模型配置”中依次选择不同厂商粘贴 Key 保存；打开任意知识点的“AI 解析”，输入问题并点击“解析”，确认本地结果立即出现，随后在下方看到流式 AI 轻解析；刷新页面后确认配置仍在且无需重填。浏览器开发者工具的网络面板中，一般厂商的 Key 只应出现在发往对应模型厂商的请求头里；Alibaba Token Plan（中国站）在 `npm start` 页面中只请求同源 `/api/ai/alibaba-token-plan-cn/...`，由本机 Node 服务转发到固定阿里云地址，离线双击 HTML 时则提示需要本机服务。其他不允许跨域的厂商仍可使用自定义 CORS 地址或网关。
