# dsh-scratchpad

Per-session **scratchpad directory** for DeepSeek Harness (`dsh`) (formerly `dsh-note`).

> Project-level file-based memory, between-turn `MEMORY.md` refresh, `/memory`,
> and the Web memory browser panel moved to [`agent-mem`](https://github.com/sjet47/agent-mem)
> so Antigravity (`agy`), `pi`, and `dsh` share one memory implementation.

## What it does

At agent creation the plugin:

1. creates `${os.tmpdir()}/dsh-scratchpad-<uid>/<session-id>` with mode `0700`;
2. registers an agent-scoped system-prompt section (`dsh-scratchpad:scratchpad`) telling the model where its session workspace lives;
3. exports `$DSH_SCRATCHPAD_DIR` to shell tool calls via `dsh-shell-env`.

The scratchpad path is passed as an absolute path in the prompt section (because `dsh` does not rewrite non-shell tool arguments) and exported as `$DSH_SCRATCHPAD_DIR` for shell calls. Unloading the plugin disposes every agent-scoped prompt section it registered.

## Config

| Key | Default | Meaning |
| --- | --- | --- |
| `enabled` | `true` | Keep the plugin loaded without injecting the scratchpad section or shell variable |
