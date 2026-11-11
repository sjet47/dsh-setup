# dsh-preset-lean

一个裁剪过的 Agent preset：在 Standard 模式的基础上砍掉五组东西，并让技能只来自你自己的技能目录（不含随应用预装的 Office 等）。

## 与 Standard 的差异

### 去掉的行

| # | 行 id | 少了什么 |
|---|---|---|
| 1 | `tool-fs-search` | `glob` `grep`（改用 `bash` 找文件） |
| 2 | `tool-goal` + `command-goal` | `create_goal` `get_goal` `update_goal` 与 `/goal` |
| 3 | `planning` | `exit_plan_mode` 与只读规划模式 |
| 4 | `tool-todo` | `todo_write` |
| 5 | `tool-plugin-manager` + `tool-plugin-market` | `plugin_manager` |

### 改掉的行：技能

`skill-filesystem` 和 `tool-skill` 被放进一个 `cordis:group`，该组 `isolate: { skills: true }` 并在组内重挂 `@deepseek-ai/dsh-skill`：

```yaml
- id: skills
  name: cordis:group
  group: true
  isolate:
    skills: true
  config:
    - id: skill-registry
      name: '@deepseek-ai/dsh-skill'
    - id: skill-filesystem
      name: '@deepseek-ai/dsh-skill-filesystem'
    - id: tool-skill
      name: '@deepseek-ai/dsh-tool-skill'
```

于是 **`skill` 工具保留**，但它读到的是该 preset 自己的注册表，Host 层注册的技能提供者进不来。桌面端在 Loader 树**之外**直接挂 `@deepseek-ai/dsh-skill-office`（见 `dsh-desktop-host/lib/index.js` 的 `desktop-office`），profile patch 够不到那一行 —— 隔离是最省事的绕法。

技能来源仍是 `dsh-skill-filesystem` 的默认根：`<projectRoot>/.dsh/skills`、`<projectRoot>/.agents/skills`、`~/.dsh/skills`、`~/.agents/skills`、`DSH_SKILLS_DIR`（若设置）。

其余的 `compaction` 与 `delegation` 组与 Standard 完全一致（含工具结果剪枝、`subagent` / `subagent_fork` / `workflow`）。

## 实测结果

profile 副本里补一条 Host 层 `dsh-skill-office` 模拟桌面端挂载，创建 `lean` 与 `standard` 两个会话对比：

| # | 维度 | Standard | Lean |
|---|---|---|---|
| 1 | 模型可见工具 | 49 | 41 |
| 2 | 少掉的工具 | — | `glob` `grep` `create_goal` `get_goal` `update_goal` `exit_plan_mode` `todo_write` `plugin_manager` |
| 3 | 多出的工具 | — | 无 |
| 4 | 技能目录 | 7 个 Office 技能 + 本地技能 | 只有本地技能 |
| 5 | 系统提示 section | 29 | 25（少 `plan:policy`、`tool:goal`、`tool:glob`、`tool:grep`） |

两边的数字都含 profile 级的东西（MCP、`dsh_im_*`、Team 工具、`working_directory`），这些换 preset 去不掉。

## 边界

1. **preset 只减自己的行**。desktop profile 自带的 agent-team（`spawn_teammate`、`wait_agent`、`team_task_*`，以及会遮蔽 preset 同名行的 `send_message` / `list_agents` / `interrupt_agent`）、`dsh-im`、magpie MCP、`working_directory` 与 Standard 共用。
2. **Plugins 页仍列出 Office 技能提供者**，它只是不进这个 preset 的技能作用域。
3. **`skill` 工具在技能目录为空时仍可用**，只是没有可加载项（你现在的 `grilling`/`ponytail` 带 `disable-model-invocation: true`，本来就不进模型目录）。
4. **profile patch 可按 `id: preset-lean` 整段覆盖 `config.plugins`**，不必改包。

## 安装

```bash
dsh plugin --profile <name> add link:/path/to/dsh-setup/packages/dsh-preset-lean
```

桌面 profile 走 Plugins 页安装（或让 Agent 用 `plugin_manager`）。装完**重启 Host** 才会在模式选择器出现 **Lean**。

## 移除

```bash
dsh plugin --profile <name> remove dsh-preset-lean
```

移除后历史里选过 Lean 的会话在恢复时找不到 preset 定义，重新选一个模式即可。

## 测试

`pnpm test` 校验 patch 结构：preset id / 保留的 18 个插件行 / 五个裁剪项全部消失 / `skills` 组的 isolate 形态 / 不含任何 Office 技能提供者 / compaction 与 delegation 的 isolate 与 Standard 一致 / `subagent` 的 toolName 与 modelDiscovery。
