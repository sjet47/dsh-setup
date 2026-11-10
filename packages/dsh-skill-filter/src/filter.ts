/**
 * Pure selection logic for `dsh-skill-filter`: turn the configured lists into
 * one predicate over discovery candidates.
 *
 * The predicates stay independent of the registry so they can be unit-tested
 * with plain objects, and so a misconfiguration fails at apply time with a
 * precise message rather than silently hiding the wrong skills.
 * @module dsh-skill-filter/filter
 */

/** The candidate fields the selectors read; a registry discovery entry's `candidate`. */
export interface SkillIdentity {
  /** kebab-case skill name, unique within one catalog. */
  name: string
  /** Provider that produced the candidate, e.g. `dsh-office` or `filesystem`. */
  provider: string
  /** Where the skill came from: `bundled`, `project-dsh`, `user-agents`, `configuration`, … */
  source: string
}

/** One selector list; every entry is a glob matched with {@link matchesPattern}. */
export interface FilterConfig {
  /** Allowlist: when non-empty, a skill survives only if it matches one entry. */
  enabledSkills: string[]
  /** Denylist of skill names. */
  disabledSkills: string[]
  /** Denylist of provider names, e.g. `dsh-office`. */
  disabledProviders: string[]
  /** Denylist of source kinds, e.g. `bundled`. */
  disabledSources: string[]
}

/**
 * Compile one glob into a matcher. `*` matches any run of characters and `?`
 * one character; every other character is literal, so `office-*` cannot
 * accidentally match `office-render/extra`.
 * @param pattern - glob to compile.
 * @returns a predicate over a candidate string.
 */
function globMatcher(pattern: string): (value: string) => boolean {
  if (pattern === '') return () => false
  const source = [...pattern]
    .map((char) => {
      if (char === '*') return '.*'
      if (char === '?') return '.'
      return char.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    })
    .join('')
  const expression = new RegExp(`^${source}$`, 'u')
  return (value) => expression.test(value)
}

/**
 * Match a value against the configured patterns.
 * @param patterns - compiled matchers.
 * @param value - candidate field to test.
 * @returns whether any pattern matches.
 */
function anyMatched(patterns: ((value: string) => boolean)[], value: string): boolean {
  return patterns.some((matches) => matches(value))
}

/**
 * Build the predicate a catalog entry has to satisfy to stay visible.
 *
 * A bypassable selectors model is deliberate: any denylist match hides a skill
 * even when an allowlist also matches it, so "everything except the bundled
 * Office provider" is one denylist entry rather than an exhaustive allowlist.
 * @param config - the four configured pattern lists.
 * @returns whether one candidate survives the filter.
 */
export function compileFilter(config: FilterConfig): (skill: SkillIdentity) => boolean {
  const allowed = config.enabledSkills.map(globMatcher)
  const disabledSkills = config.disabledSkills.map(globMatcher)
  const disabledProviders = config.disabledProviders.map(globMatcher)
  const disabledSources = config.disabledSources.map(globMatcher)
  const hasAllowlist = allowed.length > 0
  return (skill) => {
    if (hasAllowlist && !anyMatched(allowed, skill.name)) return false
    if (anyMatched(disabledSkills, skill.name)) return false
    if (anyMatched(disabledProviders, skill.provider)) return false
    if (anyMatched(disabledSources, skill.source)) return false
    return true
  }
}

/**
 * Report the first configured pattern that is obviously unusable, so a profile
 * patch cannot silently hide every skill.
 * @param config - the configured pattern lists.
 * @returns a diagnostic message, or undefined when every pattern is usable.
 */
export function describeConfigProblem(config: FilterConfig): string | undefined {
  const groups: Array<[string, string[]]> = [
    ['enabledSkills', config.enabledSkills],
    ['disabledSkills', config.disabledSkills],
    ['disabledProviders', config.disabledProviders],
    ['disabledSources', config.disabledSources],
  ]
  for (const [key, patterns] of groups) {
    for (const pattern of patterns) {
      if (pattern.trim() === '') return `skill-filter: ${key} contains an empty pattern`
    }
  }
  if (config.enabledSkills.length > 0) {
    const redundant = config.enabledSkills.filter((pattern) => config.disabledSkills.includes(pattern))
    if (redundant.length > 0) {
      return `skill-filter: enabledSkills and disabledSkills both name ${redundant
        .map((pattern) => JSON.stringify(pattern))
        .join(', ')}; the denylist wins, so the allowlist entry has no effect`
    }
  }
  return undefined
}
