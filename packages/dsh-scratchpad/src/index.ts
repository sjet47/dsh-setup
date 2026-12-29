/**
 * dsh-scratchpad — per-session scratchpad directory for DeepSeek Harness.
 *
 * Formerly `dsh-note`: project-level file-based memory, between-turn
 * `MEMORY.md` refresh, `/memory`, and the memory browser panel moved to
 * `agent-mem` (https://github.com/sjet47/agent-mem). This package owns only
 * the session-scoped scratchpad directory and `$DSH_SCRATCHPAD_DIR`.
 * @module dsh-scratchpad
 */
import z from '@deepseek-ai/schemastery'
import type { Context, Fiber } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-shell-env'
import type {} from '@deepseek-ai/dsh-system-prompt'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { scratchpadDirFor, scratchpadRoot } from './paths.js'
import { prepareScratchpad } from './prepare.js'
import { buildPromptAppend } from './prompt.js'

export const name = 'scratchpad'

/** Environment variable exported to shell calls for the session scratchpad. */
export const SCRATCH_SHELL_VAR = 'DSH_SCRATCHPAD_DIR'

export interface Config {
  /** Keep the plugin loaded but stop injecting scratchpad prompt and env. */
  enabled: boolean
}

export const Config: z<Config> = z.object({
  enabled: z.boolean().default(true),
})

interface ScratchRecord {
  scratchDir: string
  fiber?: Fiber
}

/**
 * Install the scratchpad prompt section and shell environment contributor.
 * @param ctx - plugin context.
 * @param config - resolved plugin configuration.
 */
export function apply(ctx: Context, config: Config = Config()): void {
  const records = new Map<string, ScratchRecord>()

  /**
   * Prepare one session's scratchpad dir. Idempotent; a failure degrades to
   * "no scratchpad" for that session instead of failing plugin load.
   */
  function ensureRecord(sessionId: string): ScratchRecord | undefined {
    if (!config.enabled || sessionId === '') return undefined
    const existing = records.get(sessionId)
    if (existing !== undefined) return existing
    const scratchDir = scratchpadDirFor(sessionId, scratchpadRoot())
    try {
      prepareScratchpad(scratchDir)
      const record: ScratchRecord = { scratchDir }
      records.set(sessionId, record)
      return record
    } catch (error) {
      ctx.logger.warn(
        `dsh-scratchpad: cannot prepare scratchpad dir: ${error instanceof Error ? error.message : String(error)}`,
      )
      return undefined
    }
  }

  ctx.on('agent/created', (payload: { agent: Agent }) => {
    const sessionId = String(payload.agent.id)
    const record = ensureRecord(sessionId)
    if (record === undefined) return undefined
    const block = buildPromptAppend(record.scratchDir)
    record.fiber = payload.agent.ctx.inject(['systemPrompt'], (scoped) => {
      scoped.systemPrompt.section({
        name: 'dsh-scratchpad:scratchpad',
        order: 850,
        text: () => block,
        interpolate: false,
      })
    })
    return undefined
  })

  ctx.on('agent/disposed', (payload: { agent: Agent }) => {
    const sessionId = String(payload.agent.id)
    const record = records.get(sessionId)
    if (record?.fiber !== undefined) void record.fiber.dispose()
    records.delete(sessionId)
  })

  // Agent-scoped registrations are not disposed by unloading the plugin alone:
  // keep their disposers here so an unload/HMR removes every prompt section.
  ctx.effect(() => () => {
    for (const record of records.values()) {
      if (record.fiber !== undefined) void record.fiber.dispose()
    }
    records.clear()
  })

  // Shell-call scratchpad variable. Registered through a nested inject so a
  // composition without dsh-shell-env still loads this plugin.
  ctx.inject(['shellEnv'], (scoped) => {
    scoped.shellEnv.register({
      name: 'dsh-scratchpad',
      variables: {
        [SCRATCH_SHELL_VAR]: { description: 'Per-session scratch directory for dsh-scratchpad.' },
      },
      resolve: (execution) => {
        if (!config.enabled) return {}
        const agent = execution.agent
        if (agent === undefined) return {}
        const record = records.get(String(agent.id)) ?? ensureRecord(String(agent.id))
        return record === undefined ? {} : { [SCRATCH_SHELL_VAR]: record.scratchDir }
      },
    })
  })

  ctx.logger.debug('dsh-scratchpad loaded')
}
