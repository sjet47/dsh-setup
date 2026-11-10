/**
 * dsh-skill-filter — decide which skills this DSH deployment may offer.
 *
 * dsh's skill registry has no filter hook: providers register candidates and the
 * registry merges them by name, rank, and scope. The one place every consumer
 * agrees on is `SkillRegistry#collect`, which `snapshot()` (the model-visible
 * catalog), `list()` (the session skill panel and `/skill` completion), and
 * `get(name)` (the `skill` tool's loader) all go through. This plugin wraps that
 * single read and drops the candidates the profile disallows, so one
 * configuration controls the catalog, the panel, and what can be loaded.
 *
 * It works on catalog entries rather than on provider registrations, so it also
 * covers providers that are mounted outside the Loader tree — the Desktop host
 * mounts `@deepseek-ai/dsh-skill-office` there, and no profile patch can drop
 * that row. Denying the `dsh-office` provider hides every Office skill now and
 * any it gains later.
 *
 * The wrap is installed through `ctx.effect`, so unloading the plugin restores
 * the registry untouched.
 * @module dsh-skill-filter
 */
import z from '@deepseek-ai/schemastery'
import type { Context } from '@deepseek-ai/cordis'
import { compileFilter, describeConfigProblem, type FilterConfig } from './filter.js'

export const name = 'skill-filter'
export const inject = ['skills'] as const

export interface Config extends FilterConfig {
  /** Whether the plugin filters at all; false leaves the registry alone. */
  enabled: boolean
}

export const Config: z<Config> = z.object({
  enabled: z.boolean().default(true),
  enabledSkills: z.array(z.string()).default([]),
  disabledSkills: z.array(z.string()).default([]),
  disabledProviders: z.array(z.string()).default([]),
  disabledSources: z.array(z.string()).default([]),
})

/** One discovery candidate, narrowed to the fields the selectors read. */
interface SkillCandidate {
  name: string
  provider: string
  source: string
}

/** One merged catalog entry, as the registry stores it per skill name. */
interface CatalogEntry {
  candidate: SkillCandidate
}

/** One observation returned by the registry's discovery pass. */
interface Catalog {
  entries: Map<string, CatalogEntry>
  cacheable?: boolean
}

/** The slice of `SkillRegistry` this plugin depends on. */
interface SkillRegistryLike {
  collect(options: unknown): Promise<Catalog>
}

/** Whether every key of a candidate is present, so a shape change fails loudly. */
function assertCandidate(entry: CatalogEntry): SkillCandidate {
  const candidate = entry.candidate
  if (typeof candidate?.name !== 'string') throw new TypeError('skill-filter: catalog entry has no candidate name')
  if (typeof candidate.provider !== 'string') throw new TypeError('skill-filter: catalog entry has no provider')
  if (typeof candidate.source !== 'string') throw new TypeError('skill-filter: catalog entry has no source')
  return candidate
}

/**
 * Replace the registry's discovery read with a filtered one.
 * @param ctx - plugin context carrying the `skills` service.
 * @param config - validated tunables.
 */
function apply(ctx: Context, config: Config): void {
  if (!config.enabled) return
  const problem = describeConfigProblem(config)
  if (problem !== undefined) throw new Error(problem)
  const registry = (ctx as unknown as { skills?: SkillRegistryLike }).skills
  if (registry === undefined) throw new Error('skill-filter: the skills service is absent')
  if (typeof registry.collect !== 'function') {
    throw new Error('skill-filter: the skills service exposes no collect(); the installed dsh changed and this filter cannot observe discovery')
  }
  const keep = compileFilter(config)
  const original = registry.collect
  const filtered = async function (this: SkillRegistryLike, options: unknown): Promise<Catalog> {
    const collected = await original.call(this, options)
    const entries = new Map<string, CatalogEntry>()
    let hidden = 0
    for (const [key, entry] of collected.entries) {
      if (keep(assertCandidate(entry))) entries.set(key, entry)
      else hidden += 1
    }
    if (hidden === 0) return collected
    return { ...collected, entries }
  }
  ctx.effect(() => {
    registry.collect = filtered
    return () => {
      if (registry.collect === filtered) registry.collect = original
    }
  })
  ctx.logger.debug(
    `skill-filter: hiding skills from providers [${config.disabledProviders.join(', ')}] and sources [${config.disabledSources.join(', ')}]`,
  )
}

export { apply }
