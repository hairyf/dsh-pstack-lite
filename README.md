<div align="center">
  <img src="./icon.svg" width="64" height="64" alt="PStack Lite" />
  <h1>dsh-pstack-lite</h1>
  <p>把 pstack 的仅用户调用技能装进 DeepSeek Harness：官方 <code>/</code> 指令组 + 官方技能目录。</p>
</div>

![PStack Lite 设置页](./docs/screenshots/settings.png)

![命令调起页面](./docs/screenshots/slash.png)

## 安装

需要 DSH >= `0.3.0-alpha.1`。在 **插件 → 添加插件** 中选择本仓库目录，或发布到 npm 后：

```sh
dsh plugin --profile <name> add dsh-pstack-lite
```

首次启用时自动从 [backnotprop/pstack](https://github.com/backnotprop/pstack) 安装技能，写入 `$DSH_HOME/skills/<name>`。

## 行为

- **指令**：在 DSH 官方 `/` 菜单的「指令」组注册每个技能对应的命令；描述走 DSH locale，只显示当前语言（中文 / English，其他语言回退 English）。命令不做别的，只发送 `/<skill>` 路由，由官方技能加载路径载入对应的用户 skill。
- **技能**：启动时自动同步上游仅 `disable-model-invocation: true` 且用户可调用的技能，当前 59 个；`setup-pstack` 不是仅用户调用，不安装。技能文件原样安装，不改写内容（含 frontmatter）。
- **按技能加载**：设置页按功能分组显示当前语言的简化描述；默认全部开启。关闭会从 `$DSH_HOME/skills` 移除该技能目录及对应命令，重新打开即恢复。
- **本地冲突**：初始化时检测 `$DSH_HOME/skills`、`$DSH_AGENTS_HOME/skills`（默认 `~/.agents/skills`）以及 `$DSH_HOME/skills/state.json` 中登记的 pstack 来源。存在同名技能时弹出「本地技能冲突」对话框，只提供「替换本地」；关闭对话框会保留本地并在冲突集合变化前不再提示。设置页对应行显示红色「本地冲突」和「替换本地」。替换会删除本地安装的 pstack 技能及对应来源登记，改由本插件管理。
- **更新**：来源行显示 GitHub 图标、仓库名和 commit；上游 hash 变化时显示「更新」，一致时显示灰色「已是最新」。
- **禁用插件**：技能文件留在官方目录，DSH 继续加载；插件只撤下自己的指令、设置页和更新入口。不修改 profile 配置，不注册技能提供器。
- **模型工具**：不新增、不替换。

状态与下载缓存位于 `$DSH_HOME/state/pstack-lite` 和 `$DSH_HOME/cache/pstack-lite`。解压使用系统 `tar`。技能文件原样安装，因此也会出现在 DSH 的「技能」菜单中；除本地冲突替换外，本插件不会删除其他来源的副本。

<details>
<summary>本地冲突提示与行内替换</summary>

![本地冲突提示](./docs/screenshots/conflict.png)

![本地冲突行](./docs/screenshots/conflict-rows.png)

</details>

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
