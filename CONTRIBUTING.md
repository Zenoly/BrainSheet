# GitHub 建仓与五人协作

## 全组开发环境

A 至 E 和 GitHub Actions 使用根目录 [`.nvmrc`](.nvmrc) 指定的完整 Node.js 版本。首次安装和 Windows 步骤见 [README](README.md#先运行)。每次打开终端先切换版本，在项目根目录运行 `npm run env:check`，确认版本一致且 `node:sqlite` 可加载后再开始工作。

升级时在同一次变更中更新 `.nvmrc`、`package.json` 的 `engines.node` 及 README，通知组员重新安装和切换。CI 直接读取 `.nvmrc`。

## A 首次提交

建议用空的私有仓库 BrainSheet，先不创建远端 README 或许可证。解压后进入含 package.json、README.md 和 .github 的目录。执行下面的命令，把 OWNER 替换为实际账号，远端也可换成自己的 SSH 地址。

```bash
npm run check
git init -b main
git add .
git status --short
git diff --cached --check
git commit -m "chore: import BrainSheet 2.0 team baseline"
git remote add origin https://github.com/OWNER/BrainSheet.git
git push -u origin main
```

检查 `git status` 是否包含 .github、AGENTS.md、data、src、scripts、tests 和 docs。dist 被忽略是预期行为。不要只提交压缩包。若仓库已有历史，先克隆远端，在新分支复制解压内容，核对差异后提 PR，不覆盖已有历史。

在仓库设置中邀请其他四位成员为协作者。任务代号 A 至 E 仅用于分工，未绑定或虚构 GitHub 账号。成员接受邀请后，按[任务总表](docs/TASKS.md)逐项分配 Issue。仓库配置允许时，可将主分支合并条件设为一次他人复核及检查通过。

## 组员操作示例

以下为 C 修改知识库的例子。其他人换用自己的分支和文件路径。

```bash
git clone https://github.com/OWNER/BrainSheet.git
cd BrainSheet
git switch -c feature/content
nvm use
npm run env:check
npm start
```

验证后停止开发服务，检查改动并推送分支。

```bash
npm run check
git add data/knowledge/relations.json
git diff --cached --check
git commit -m "docs: clarify the antisymmetry example"
git push -u origin feature/content
```

向 main 提交 Pull Request。用仓库模板填写任务编号、测试结果和复核人。若 main 有更新，在自己的分支执行 `git fetch origin`、`git merge origin/main`，处理冲突并重新测试，再推送当前分支。不要靠替换整份文件解决他人的修改。

## 合并与交付

1. 接口未变时，A 按完成顺序合并。若改动涉及字段或事件，先提交兼容旧调用方的接口及回归测试，再切换使用方。
2. 在 Actions 已启用且 runner 可用的仓库，检查任务执行 Node 测试、构建和 Chrome 交互检查。通过后保留离线 HTML 构建物，无自动部署。
3. A 在合并后的 main 运行 `npm run check`，E 用生成的页面实测。记录提交号和已知限制。保留上一份可演示文件，必要时回退到它。
4. 如需分发已验证源码，使用下列命令。先检查 Git 工作区，避免遗漏尚未提交的改动。Git 归档只含源码，离线页面可另附给试用者。

```bash
git status --short
git rev-parse --short HEAD
git archive --format=zip --prefix=BrainSheet/ -o ../BrainSheet-source.zip HEAD
```
