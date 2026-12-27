# 《会了么》A　产品与集成 · M5、M6

建议分支 `feature/coach-core`，E 复核。维护 `scripts/`、`src/core/`（E 的 `priority.js` 除外）、根配置和公共协议。按[任务总表](../TASKS.md)协调跨模块变更。

## 已交付的基线

- [x] A1　本机进度 GET、PUT 接口及 SQLite 建表。开发与 CI 使用 `.nvmrc` 对应的 Node.js 24.24.0。
- [x] A2　对称性单题可提交、锁定、重启恢复，离线 HTML 独立保存进度。
- [x] A3　已登记训练样式和题库，支持 `data-coach` 操作、失败重试、开放时间校验和服务注入。

## 待集成与验收

- [ ] 按[组装示例](../COACH-PARALLEL.md#integration)核对 C 的九题，重启服务，待 D、E 导出就绪再组装。B 的视图需兼容无画像状态。
- [ ] 确认三题交齐才推荐。完成变式后立即更新画像、排序和首页摘要，重启恢复首答、提示、结果与复测时间。首次加载不自动打开训练窗。
- [ ] 与 E 验证写失败重试、重复提交、注入时间、原看板与离线训练。保留六卡手动换批、收藏迁移、详情及原问答。
- [ ] 在同一提交生成离线版，核对源码版本、两种模式的实测记录、已知限制及备用方案。按[任务书](../COACH-MVP.md)区分真实试用和模拟数据。

## 复制给 Codex

```text
我负责《会了么》A 集成。检查 git status，阅读 AGENTS.md、README.md、docs/TASKS.md、docs/tasks/A-core.md、docs/PRD.md、docs/COACH-MVP.md、docs/COACH-PARALLEL.md 和 docs/INTERFACE.md 第 5 节。按 .nvmrc 切换版本并执行 npm run env:check。以 b2c94a1 已完成的单题链路为基线，核对 B/C/D/E 实际交付。只修改 A 负责的核心、构建、配置、接口文档和新增专项测试。保留其他人的工作，不改 E 的 priority.js。
在 D、E 模块已存在时，将 grade、getHint、createProfileBuilder(db.exercises) 返回的 buildProfile 和 recommend 注入 createCoach，保留测试覆盖服务的能力。缺模块时保持单题可用，列明依赖，勿伪造正式结果。与 B 确认首页恢复不弹窗。复核九题、到期复测、首次提交锁定、失败重试和存储隔离。按 docs/TESTING.md 运行 npm run check、npm run smoke，使用临时数据库验证 npm start 及断网 HTML。报告命令、真实结果、未测内容和交接问题。未经本次授权不合并、推送或发布。
```
