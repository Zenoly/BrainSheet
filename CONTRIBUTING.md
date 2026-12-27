# 《会了么》GitHub 五人协作

## 同步开发基线

首次获取仓库时执行以下命令。已有本地仓库的成员直接进入项目目录。

```bash
git clone https://github.com/kisum9/BrainSheet.git
cd BrainSheet
```

先看 `git status`，保留正在进行的工作。工作区干净时同步主分支，按[任务总表](docs/TASKS.md)创建自己的分支。以下用 C 举例，已有同名分支时使用 `git switch feature/coach-content`。

```bash
git switch main
git pull --ff-only origin main
git switch -c feature/coach-content
```

开发机和 GitHub Actions 共用 [`.nvmrc`](.nvmrc)。在 macOS 或 Linux 上首次运行 `nvm install`，每个新终端运行 `nvm use`。Windows 步骤见 [README](README.md#先运行)。执行 `npm run env:check` 后，复制角色任务卡中的提示词开始开发。升级版本时一并更新 `.nvmrc`、`package.json` 的 `engines.node` 及相关说明和任务卡。

## 分支与 PR

参照[并行开发约定](docs/COACH-PARALLEL.md)先用样例独立验证。其他分支尚未提供的接口只在测试中模拟。遇到跨模块问题，在 Issue 中给出输入、预期输出与复现步骤，交 A 协调。一个 PR 只包含对应角色的工作。以下命令用于 C 完成题库和测试后提交自己的分支。

```bash
npm run check
git status --short
git add data/exercises.json tests/coach-content.test.js
git diff --cached --check
git diff --cached --stat
git commit -m "feat: 补齐九道关系练习与分级提示"
git push -u origin feature/coach-content
```

向 `main` 提交 PR，按模板填写需求号、复核人、验证结果和待联调项。若主分支更新，在自己的分支执行 `git fetch origin`、`git merge origin/main`，按文件边界解决冲突后重新验证。不要用整份文件覆盖他人的修改。

## 合并与交付

1. A 按[联调清单](docs/COACH-PARALLEL.md#integration)接入九题、判分、画像、推荐和界面。E 负责 `src/core/priority.js`、验收与试用。
2. GitHub Actions 运行 Node 测试、构建和 Chrome 冒烟，留存单文件 HTML。实际训练和持久化按[测试清单](docs/TESTING.md)另验。
3. A、E 记录同一提交号、实测范围、已知限制和回退文件。需要分发源码时，先检查工作区和提交号，再执行 `git archive --format=zip --prefix=BrainSheet/ -o ../BrainSheet-source.zip HEAD`。源码包不含构建目录、个人学习记录和本地原题表。
