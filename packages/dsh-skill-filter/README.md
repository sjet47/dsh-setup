# dsh-skill-filter

决定这个 DSH 部署**提供哪些技能**：按技能名、提供者、来源排除，一处配置同时作用于模型可见目录、会话技能面板、以及 `skill` 工具的加载。

用来替掉「靠换 preset 才能改技能集」的做法 —— 一个插件，所有模式统一生效。

## 为什么需要它

dsh 的 `@deepseek-ai/dsh-skill` 注册表**没有过滤钩子**：

1. `Config` 只有 `collectCacheMaxEntries`，没有 allow/deny。
2. 事件只有 `skills/change`，没有「候选将被采纳」的拦截点。
3. 模型看到的那份目录由 `dsh-tool-skill` 在 `agent/pre-step` 从 `ctx.skills.snapshot()` 生成，`Config` 只有 `catalogDescriptionMaxLength`。
4. 桌面端的 Office 技能来自 `dsh-desktop-host`，它在 Loader 树**之外**直接 `ctx.plugin(skill-office)`，profile patch 找不到那一行。

所以官方路径只有两条：换 preset（在 `isolate: { skills: true }` 里重挂注册表），或者包一层读路径。本插件走后者。

## 工作原理

`SkillRegistry` 的四个读方法里，`snapshot()`（模型目录）、`list()`（技能面板 / 命令补全）、`get(name)`（`skill` 工具加载）**全部经由 `this.collect(options)`**。插件在 apply 时把 `collect` 包一层，按配置过滤返回的 `entries`，并用 `ctx.effect` 登记还原，卸载即恢复原状。

于是：

| 消费方 | 走的方法 | 结果 |
|---|---|---|
| 模型可见技能目录（`skill` 工具描述 + `agent/pre-step` 注入的 catalog） | `snapshot()` | 只剩允许的技能 |
| 会话技能面板 / `/skill:` 补全 | `list()` | 同上 |
| `skill` 工具实际加载 | `get()` | 被排除的返回 `undefined`，工具报找不到 |

过滤发生在**候选层**（`{name, provider, source}`），所以不依赖注册表的 `rank`/`providerOrder` 排序，也不会产生同名影子带来的告警；提供者以后新增技能，按 provider / source 的排除项自动覆盖。

## 配置

四个选择器都是 glob（`*` 任意串、`?` 单字符，其余字符按字面匹配，整串锚定）：

| 字段 | 默认 | 作用 |
|---|---|---|
| `enabled` | `true` | 关掉插件只取消过滤，不卸载 |
| `enabledSkills` | `[]` | 白名单；非空时只保留匹配项 |
| `disabledSkills` | `[]` | 按技能名排除 |
| `disabledProviders` | `[]` | 按提供者名排除（如 `dsh-office`、`filesystem`） |
| `disabledSources` | `[]` | 按来源排除（`bundled`、`project-dsh`、`project-agents`、`custom`、`user-dsh`、`user-agents`、`configuration`） |

黑名单优先于白名单（同一个模式同时出现在两边会报错，避免「配了没效果」）。

最常用的配置 —— 去掉桌面端预装的 7 个 Office 技能：

```yaml
- id: skill-filter
  name: dsh-skill-filter
  config:
    disabledProviders:
      - dsh-office
```

## 安装

```bash
dsh plugin --profile <name> add link:/path/to/dsh-setup/packages/dsh-skill-filter
```

桌面 profile 走 Plugins 页安装（或让 Agent 用 `plugin_manager`）。装完重启 Host。

装上后 `id: skill-filter` 的行已由 bundle patch 插入，配置只用在自己的 profile patch 里按这个 id 覆盖 `config`。

## 边界

1. **按 id 的局部排除需要知道名字**。`disabledProviders` / `disabledSources` 不需要；`disabledSkills` 要写名字或 glob。
2. **依赖 `collect()` 这一个方法存在**。dsh 换实现时会先在这里抛 `exposes no collect()`，而不是静默失效；升级 dsh 后跑一遍 `pnpm test` 与下面的验收即可。
3. **Plugins 页仍会显示技能提供者插件本身**。它只是不再进入任何会话的技能目录。
4. **不影响权限与工具**。过滤的是技能目录；其它工具照旧。

## 验收

在 profile 副本里补一条 Host 层 `@deepseek-ai/dsh-skill-office` 模拟桌面端挂载，然后：

1. 不装插件：`skills/list` 返回 7 个 Office 技能 + 本地技能。
2. 装插件且 `disabledProviders: [dsh-office]`：只剩本地技能；`skill("office")` 报找不到。
3. 关掉插件（`enabled: false`）：恢复全部。

`pnpm test` 覆盖：空配置不过滤、三种选择器、glob 锚定与 `?`、正则元字符按字面、白名单+黑名单优先级、空模式与重复模式报错、包装转发参数、卸载还原、缺 `collect` 显式报错、候选字段缺失显式报错。
