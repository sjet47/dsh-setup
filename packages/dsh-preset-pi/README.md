# dsh-preset-pi

一个 Agent preset bundle：工具集对齐 Standard 模式，但**技能只来自你自己的技能目录**，不加载随应用预装的 Office 等技能。

给习惯了 pi「内置 tool + 本地 skill」体感、又不想在每次会话里看到一堆 Office 技能的人用。

## 它做什么

装进 profile 后，新建任务时的模式选择器多出 **Pi** 一项（紧跟在 Standard 后面）。选中后该会话的模型可见工具为：

| # | 组 | 工具 |
|---|---|---|
| 1 | 文件 | `read` `write` `edit` `read_image` |
| 2 | 终端 | `bash`（Windows 上为 `pwsh`） |
| 3 | 检索 | `glob` `grep` |
| 4 | 技能 | `skill`（只列本地技能，见下） |
| 5 | 提问 | `ask_user_question` |
| 6 | 进度 | `todo_write` |
| 7 | 目标 | `create_goal` `get_goal` `update_goal` |
| 8 | 计划 | `exit_plan_mode` |
| 9 | 子代理 | `subagent` `subagent_fork` `list_agents` `send_message` `interrupt_agent` |
| 10 | 编排 | `workflow` |
| 11 | 后台任务 | `job_list` `job_output` `job_kill` |
| 12 | 定时 | `schedule_create` `schedule_edit` `schedule_list` `schedule_view` |
| 13 | 网络 | `web_search` `web_fetch` |
| 14 | 交付 | `present` |
| 15 | 插件管理 | `plugin_manager` |
| — | 上下文 | 自动压缩 + 工具结果剪枝 + `/compact`（不是工具） |

`run_code`（PTC 的编程式调用）与 `plugin_market` 有意不开；要按程序批量调用工具时改用 PTC 模式。

## 与 Standard 的唯一差异：技能隔离

Standard 模式的技能目录来自 Host 层的技能注册表，桌面端会在 Loader 树**之外**直接挂载 `@deepseek-ai/dsh-skill-office`（见 `dsh-desktop-host/lib/index.js` 的 `desktop-office` 组合），所以 profile patch 关不掉那 7 个 Office 技能。

本 preset 改为在 preset 自己的隔离 realm 里重新提供技能服务：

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

`isolate.skills` 让组内的 `ctx.skills` 指向一个全新的注册表，组内重挂的 `dsh-skill` 提供该实例，于是 Host 层注册的 Office / 推荐类技能提供者不会进入这个会话的模型可见目录。技能来源仍是 `dsh-skill-filesystem` 的默认根：

1. `<projectRoot>/.dsh/skills`
2. `<projectRoot>/.agents/skills`
3. `~/.dsh/skills`
4. `~/.agents/skills`
5. `DSH_BUNDLED_SKILL_DIR`（若设置）

隔离语义已端到端验证（不是只读代码推断）：在 profile 副本里补一条 Host 层 `@deepseek-ai/dsh-skill-office` 行模拟桌面端的挂载，然后分别用 `pi` 和 `standard` 建会话调 `skills/list`：

1. `standard` 会话：`office` `office-docx` `office-export-pdf` `office-pptx` `office-recalculate` `office-render` `office-xlsx` + 本地技能。
2. `pi` 会话：只剩 `~/.agents/skills` 下的本地技能，7 个 Office 技能与 `office` 路由器都不出现。

`skills/list`（`sessionSkillCatalog`，命名空间 `skills`）解析的是**该会话 preset 的注册表**，所以模型可见目录、`skill` 工具可加载的集合、以及会话内的技能面板三者一致。

### 已知边界

1. **Plugins 页仍会列出 Office 技能提供者**。它是个 Host 层的插件行，只是不再进入 `pi` 会话的技能作用域；`standard` 会话里照旧可用。
2. **preset 只减自己的行，减不掉 profile 级的工具**。desktop profile 自带的 agent-team（`spawn_teammate`、`team_task_*`、`wait_agent`）、`dsh-im`、magpie MCP 与其它 preset 共用，选中 Pi 模式并不会让它们消失。
3. **profile patch 可以整段覆盖本行**。和内置 preset 一样，按 `id: preset-pi` 覆盖 `config.plugins` 即可定制，不必改包。

## 安装

包本身只是一份 bundle patch（`dsh.bundle.patch`），没有运行时代码。装进 profile：

```bash
dsh plugin --profile web add link:/path/to/dsh-setup/packages/dsh-preset-pi
```

桌面 profile 的 CLI 被 Electron 独占，改用界面的 Plugins 页安装（或让 Agent 用 `plugin_manager`），Windows / 桌面端装完后需要重启 Host。

`dsh.bundle.patch` 会插入 `id: preset-pi` 的 `@deepseek-ai/dsh-agent-preset` 行，无需再改 `cordis.patch.yml`。

## 验证

已经在 profile 副本上跑通的检查（详见上节的端到端结果）：

1. `dsh --profile <copy> --dump-config` 里出现 `preset-pi` 行，`skills` 组带 `isolate: { skills: true }`。
2. 启动副本后 boot 无 `did not activate` / skip 行。
3. `agentPresets/list` 返回 `pi`（`name: Pi`，`order: 2`，排在 `ptc` 前）。
4. `session/create` 以 `agentPreset: "pi"` 建会话成功（preset 组合通过激活审计）。
5. `skills/list` 对比：`standard` 有 7 个 Office 技能，`pi` 没有。

装到真实 desktop profile 后需要**重启 Host**（新 bundle 的 patch 只在启动时合成），重启后模式选择器出现 **Pi**。

`pnpm test` 覆盖 patch 结构：preset id / 工具行齐全 / `skills` 组的 isolate 形态 / 不含任何 Office 或推荐类技能提供者 / 其余三个 group 的 isolate 与 Standard 一致。

## 移除

```bash
dsh plugin --profile <name> remove dsh-preset-pi
```

移除后已选过 Pi 模式的历史会话在恢复时会找不到 preset 定义（registry 拒绝恢复），重新选一个模式即可；新会话不受影响。
