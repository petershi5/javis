# Javis

Javis 是一个本地优先的个人 GitHub 管理界面。它通过 `gh` 读取 repo、PR、CI 状态，并生成简短的每日 repo 分析报告。

## 功能

- 常用 repo 管理和同步
- 支持扫描 GitHub owner / org 下的全部 repo，例如 `https://github.com/petershi5`
- 也支持手动输入单个 repo，例如 `petershi5/javis` 或完整 GitHub repo URL
- 订阅源会持久保存，`Fast sync` / `Full sync` 会重新扫描订阅的 org / repo
- `Fast sync` 只发现 repo 基础信息并同步已关注 repo 的开放 PR
- `Full sync` 会额外同步最近已合并 / 已关闭 PR，用于早报
- Repos 管理页可以勾选关注 repo，未关注 repo 不进入 PR 同步和日报
- Open PR、CI、review、停滞状态聚合
- 最近已合并 / 已关闭 PR 观察，用来生成跨时区协作摘要，默认窗口为 2 天
- Attention score 排序
- 中英双语 UI 和每日分析报告生成
- SQLite 本地缓存，数据保存在 `.javis/javis.db`

## 开发

```bash
npm install
npm run dev
```

默认地址：

- UI: `http://127.0.0.1:5173`
- API: `http://127.0.0.1:8787`

运行前需要安装并登录 GitHub CLI：

```bash
gh auth login
```
