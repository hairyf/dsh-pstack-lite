<div align="center">
  <img src="./icon.svg" width="64" height="64" alt="PStack Lite" />
  <h1>dsh-pstack-lite</h1>
  <p>把 pstack 的仅用户调用技能装进 DeepSeek Harness 官方技能目录。</p>
</div>

![PStack Lite 设置页](./docs/screenshots/settings.png)

## 安装

需要 DSH >= `0.3.0-alpha.1`。在 **插件 → 添加插件** 中选择本仓库目录，或发布到 npm 后：

```sh
dsh plugin --profile <name> add dsh-pstack-lite
```

首次启用时自动从 [backnotprop/pstack](https://github.com/backnotprop/pstack) 安装技能，写入 `$DSH_HOME/skills/<name>`。

## 行为

- **命令**：由 DSH 原生 `/` 技能来源提供，每个命令只加载对应的用户技能；本插件不注册命令处理器。
- **技能筛选**：只安装 `disable-model-invocation: true` 且用户可调用的技能。上游当前 59 个；`setup-pstack` 不是仅用户调用，不安装。
- **工具**：不新增、不替换。`subagent`、`list_subagent_models`、`ask_user_question`、`read` 等 DSH 原生工具已覆盖 pstack 技能所需。
- **更新**：来源行显示 GitHub 图标、仓库名与安装 commit；上游 hash 变化时显示「更新」，否则显示灰色「已是最新」。
- **按技能加载**：技能按功能分组，默认全部加载。关闭会从 `$DSH_HOME/skills` 移除该技能目录，重新打开即恢复。
- **禁用插件**：技能文件保留在官方目录，DSH 继续加载；插件只撤下自己的更新入口与设置页。不修改 profile 配置，不注册技能提供器，不接管其他来源。

状态与下载缓存位于 `$DSH_HOME/state/pstack-lite` 和 `$DSH_HOME/cache/pstack-lite`。解压使用系统 `tar`。如果 profile 里另有 pstack 技能来源，DSH 按官方优先级解析；本插件不会移除其他来源的副本。

<details>
<summary>有更新时的来源行</summary>

![有更新时](./docs/screenshots/update-available.png)

</details>

## 开发

```sh
pnpm install
pnpm test
pnpm build
```

## 许可证

MIT
