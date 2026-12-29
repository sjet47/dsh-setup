# dsh-setup

Personal [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) plugin collection — the dsh counterpart of [pi-setup](../pi-setup). Each package is an independently installable dsh bundle.

## Plugins

| # | Package | What it does | Ported from |
|---|---------|--------------|-------------|
| 1 | [`dsh-mr`](packages/dsh-mr/README.md) | Current branch's GitLab MR / GitHub PR in the session header, plus `/mr` | `pi-mr` |
| 2 | [`dsh-wakatime`](packages/dsh-wakatime/README.md) | WakaTime heartbeats for sessions, tools and AI line changes | `pi-wakatime` |
| 3 | [`dsh-scratchpad`](packages/dsh-scratchpad/README.md) | Per-session scratchpad directory (`$DSH_SCRATCHPAD_DIR`); project memory & browser moved to [`agent-mem`](https://github.com/sjet47/agent-mem) | `pi-scratchpad` |
| 4 | [`dsh-recap`](packages/dsh-recap/README.md) | One-line session recap on demand, on resume, or after five idle minutes | `pi-recap` |
| 5 | [`dsh-mermaid`](packages/dsh-mermaid/README.md) | Draw the Mermaid diagrams in a Chat message in a frame-wide viewer | Alma |
| 6 | [`dsh-skill-filter`](packages/dsh-skill-filter/README.md) | Choose which skills this deployment offers — deny by skill name, provider, or source across the catalog, panel, and loads | |
| 7 | [`dsh-preset-lean`](packages/dsh-preset-lean/README.md) | An agent preset: Standard mode without glob/grep, goals, plan mode, todo, and plugin management, with skills kept but isolated from the bundled Office provider | |

Every package ships the display resources the Plugins page reads without activating the plugin — `locale/en.json` + `locale/zh.json` (`meta.title`, `meta.description`) and `icon.svg` — and exports `Config` for its tunables, plus client copy registered through `@deepseek-ai/dsh-client-locale` so the UI follows Settings → Language.

## What changed in the DSH-fitting pass

1. **Effective working directory.** dsh-mr reads `ctx.workingDirectory`, falling back to the Session header, so a Session moved with the `working_directory` tool is looked up where it now works.
2. **Frame-owned overlays.** Both panels render in the `shell.overlay` slot instead of `createPortal(document.body)`, once per Session, with `aria-modal`, initial focus, a Tab trap, and Escape handling.
3. **Host config.** Every plugin exposes `Config` for its tunables (refresh window, idle delay, retention, disable switch) so a profile patch survives upgrades.
4. **State hygiene.** Recap records are written atomically with `0600` in a `0700` directory and pruned by age; `/recap clear` also deletes the file, and dismiss persists. WakaTime uses its own state directory and log and prunes them.
5. **Correct teardown.** Pending recap timers, in-flight requests, and agent-scoped prompt sections are disposed when the plugin unloads.

## Build

```bash
pnpm install
pnpm run build       # tsc host entries + client bundles
pnpm test            # node:test against built output
pnpm run smoke       # render each client bundle's slots in Node
```

A package with a browser half compiles `src/client.tsx` to CommonJS and wraps it in the dsh module-loader frame at `lib/client.js`; `package.json`'s `dsh.client` then makes the Host serve it. A client that imports more than one module goes through esbuild instead (listed in `BUNDLED_CLIENTS` in `scripts/build.mjs`): the module loader's `require` resolves package names only, so a relative import between compiled client files would not load, while `react` and the other platform baseline modules stay external. A client-only slot that a standalone bundle cannot depend on (such as `shell.overlay`, declared by `dsh-client-ui-layout`) is mirrored in `types/*.d.ts` as a module augmentation for the client build.

## dsh compatibility

1. Every package declares `engines.dsh` as a caret range over the dsh line it was built against (`^0.2.1-rc.3`), so an rc or patch bump inside `0.2.x` keeps loading without an edit.
2. The Host enforces that range at boot: an unsatisfied range makes it **skip the whole bundle** (`dsh: skipping profile bundle "dsh-scratchpad": Error: Plugin dsh-scratchpad@0.1.0 is incompatible with dsh …`) and the plugin disappears from the UI — no panel, no command, no route. `dsh plugin allow-version` only silences that gate; it does not fix a real API break.
3. After updating the dsh app, run `pnpm install` (this pulls the matching `@deepseek-ai/*` devDependencies used for type checking), then `pnpm run build && pnpm test && pnpm run smoke`. When dsh moves to a new minor, bump the root `devDependencies` and every `engines.dsh` together.
4. Host rows and routes only come from the newly composed tree, so a version change needs a dsh restart; client bundles reload on their own.

## Hot reloading a linked plugin

After `pnpm run build`, host-side code changes land on the running profile one of two ways. Neither needs a restart.

**1. Toggle the plugin off and on again (no configuration).** Any write to the profile — enabling or disabling an entry, adding a bundle — calls `plugin-manager`'s `reload()`, which calls `hmr.reconcileProfile()`. That is not a watcher: it compares every module loaded from the profile and its linked packages against disk, keyed by `ino:size:mtimeMs`. Changed modules are evicted and their Loader entries restarted, so the next request runs the new code. This works under the default `hmr` configuration, covers *every* linked package at once, and costs two clicks. The tradeoff is that it is manual, and restarting the entry drops in-memory plugin state (recap re-reads its record from disk, for example).

**2. Let `dsh-hmr` watch the package (automatic).** The default is deliberately conservative: `dsh-base` mounts `@deepseek-ai/dsh-hmr` with `root: []`, so only profile patch files are watched and module files are not — which is why a plain `build` appears to change nothing. Opt a package in under the profile's `cordis.patch.yml`:

```yaml
- id: hmr
  name: "@deepseek-ai/dsh-hmr"
  config:
    base: /home/sjet/repo/dsh-setup/packages
    root:
      - dsh-recap/lib
```

`root` entries resolve against `base`, and the default `ignored` already excludes `**/node_modules`. Then `pnpm run build` alone publishes host changes: verified by patching a route's response body and seeing the new field within 8 s, with the same patch under `root: []` staying invisible.

Both paths only reach modules inside the profile directory or a linked package's real path. Client halves and `cordis.patch.yml` edits reload on their own either way.

## Install

From the Web **Plugins** page:

1. **Add plugin** → **Install a third-party plugin**
2. Enter an absolute local path (`link:/home/sjet/repo/dsh-setup/packages/dsh-scratchpad`), a Git address, or a published package name
3. Install, then switch the new bundle **On**
4. Restart dsh: client bundles reload through HMR, host rows (including a newly added `Config`) do not. Editing an existing plugin is different — see [Hot reloading a linked plugin](#hot-reloading-a-linked-plugin)

For a scratch profile during development:

```bash
dsh --profile dev --from-default-profile web --dump-config   # create it
dsh plugin --profile dev add link:/home/sjet/repo/dsh-setup/packages/dsh-scratchpad
# append "dsh-scratchpad" to dsh.profile.bundles in ~/.dsh/profiles/dev/package.json
dsh dev --port 33999 --no-open
```

The CLI's `dsh plugin add` installs the dependency; selecting the bundle is the Plugins page's job (or a manual `dsh.profile.bundles` entry as above).

## Notes for porting more plugins

1. **Third-party bundles resolve their own copy of `@deepseek-ai/*`.** Brand-sensitive entry points (for example `appendPluginRecord`, which calls a private Session method) therefore fail against runtime instances. Prefer public Session methods plus your own storage.
2. **`@deepseek-ai/*` imports that are type-only must stay type-only** (`import type`), so the bundle has no runtime dependency on the duplicated package.
3. **Client-host traffic uses the authenticated exact-Fetch registry**, `ctx.connection.fetch.register({ path: '/api/<plugin>/...' })`. The path must include the `/api/` prefix; only the owner Peer reaches it, so no token handling is needed.
4. **The browser half is a `window.__ModuleLoader__.load({ id, factory })` bundle** that may `require` only the platform baseline: `react`, `react/jsx-runtime`, `react-dom`, `react-dom/client`, `@deepseek-ai/cordis`, `zod`, `@tanstack/react-virtual`, `@deepseek-ai/dsh-client-store`, `@deepseek-ai/dsh-client-ui-slots`, `@deepseek-ai/dsh-client-ui-primitives`, `@deepseek-ai/dsh-client-ui-dockkit`.
5. **A frame-wide panel belongs in `shell.overlay`.** Do not append to `document.body`: the shell owns z-order, the click-through layer, the mask, and the `--dsh-frame-*` chrome insets.
6. **Client copy goes through the locale service.** Register a namespace in `apply` and bind it (or declare `locale: '<ns>'` on the slot registration); the shipped `locale/*.json` files are only for the Plugins page, which never activates the plugin.
