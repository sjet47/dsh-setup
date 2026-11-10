import assert from 'node:assert/strict'
import { test } from 'node:test'
import { compileFilter, describeConfigProblem } from '../lib/filter.js'
import { apply } from '../lib/index.js'

/** A candidate with the three fields the selectors read. */
const skill = (name, provider, source = 'bundled') => ({ name, provider, source })

/** Every selector list empty, as the schema defaults produce. */
const none = () => ({
  enabledSkills: [],
  disabledSkills: [],
  disabledProviders: [],
  disabledSources: [],
})

test('an empty configuration keeps every skill', () => {
  const keep = compileFilter(none())
  for (const candidate of [skill('office', 'dsh-office'), skill('grilling', 'filesystem', 'user-agents')]) {
    assert.equal(keep(candidate), true)
  }
})

test('a provider denylist hides every skill that provider offers', () => {
  const keep = compileFilter({ ...none(), disabledProviders: ['dsh-office'] })
  assert.equal(keep(skill('office', 'dsh-office')), false)
  assert.equal(keep(skill('office-xlsx', 'dsh-office')), false)
  assert.equal(keep(skill('grilling', 'filesystem', 'user-agents')), true)
})

test('name patterns are globs anchored to the whole name', () => {
  const keep = compileFilter({ ...none(), disabledSkills: ['office-*'] })
  assert.equal(keep(skill('office-docx', 'dsh-office')), false)
  assert.equal(keep(skill('office', 'dsh-office')), true, 'office itself does not match office-*')
  assert.equal(keep(skill('office-docx-backup', 'filesystem')), false)
  assert.equal(keep(skill('my-office-docx', 'filesystem')), true, 'the pattern is anchored at the start')
})

test('? matches exactly one character', () => {
  const keep = compileFilter({ ...none(), disabledSkills: ['office-????'] })
  assert.equal(keep(skill('office-docx', 'dsh-office')), false, 'docx is four characters')
  assert.equal(keep(skill('office-docxx', 'dsh-office')), true)
})

test('regex metacharacters in a pattern stay literal', () => {
  const keep = compileFilter({ ...none(), disabledSkills: ['a.c'] })
  assert.equal(keep(skill('a.c', 'filesystem')), false)
  assert.equal(keep(skill('abc', 'filesystem')), true)
})

test('a source denylist covers bundled skills from any provider', () => {
  const keep = compileFilter({ ...none(), disabledSources: ['bundled'] })
  assert.equal(keep(skill('office', 'dsh-office')), false)
  assert.equal(keep(skill('grilling', 'filesystem', 'user-agents')), true)
})

test('an allowlist admits only its matches and the denylist still wins', () => {
  const keep = compileFilter({
    ...none(),
    enabledSkills: ['grilling', 'ponytail'],
    disabledSkills: ['ponytail'],
  })
  assert.equal(keep(skill('grilling', 'filesystem', 'user-agents')), true)
  assert.equal(keep(skill('ponytail', 'filesystem', 'user-agents')), false)
  assert.equal(keep(skill('office', 'dsh-office')), false)
})

test('an empty pattern is rejected instead of silently hiding nothing', () => {
  assert.match(describeConfigProblem({ ...none(), disabledProviders: [''] }), /empty pattern/u)
  assert.equal(describeConfigProblem({ ...none(), disabledProviders: ['dsh-office'] }), undefined)
})

test('a pattern listed on both sides is reported as having no effect', () => {
  const problem = describeConfigProblem({
    ...none(),
    enabledSkills: ['grilling'],
    disabledSkills: ['grilling'],
  })
  assert.match(problem, /denylist wins/u)
})

/** A stand-in registry recording the calls its consumers make. */
function fakeRegistry(entries) {
  const byName = new Map(entries.map((candidate) => [candidate.name, { candidate }]))
  const registry = {
    calls: 0,
    async collect() {
      registry.calls += 1
      return { entries: new Map(byName), cacheable: true }
    },
  }
  return registry
}

/** A context stand-in carrying the registry, the disposer registry, and a logger. */
function fakeContext(registry) {
  const disposers = []
  return {
    skills: registry,
    disposers,
    logger: { debug() {} },
    effect(install) {
      disposers.push(install())
    },
  }
}

const names = async (registry, options = {}) =>
  [...(await registry.collect(options)).entries.keys()].sort()

test('apply narrows collect() to the allowed skills', async () => {
  const registry = fakeRegistry([
    { name: 'office', provider: 'dsh-office', source: 'bundled' },
    { name: 'office-docx', provider: 'dsh-office', source: 'bundled' },
    { name: 'grilling', provider: 'filesystem', source: 'user-agents' },
  ])
  const ctx = fakeContext(registry)
  apply(ctx, { ...none(), enabled: true, disabledProviders: ['dsh-office'] })
  assert.deepEqual(await names(registry), ['grilling'])
})

test('apply leaves the observation untouched when nothing is hidden', async () => {
  const registry = fakeRegistry([{ name: 'grilling', provider: 'filesystem', source: 'user-agents' }])
  const ctx = fakeContext(registry)
  apply(ctx, { ...none(), enabled: true, disabledProviders: ['dsh-office'] })
  const collected = await registry.collect({})
  assert.equal(collected.entries.size, 1)
  assert.equal(collected.cacheable, true, 'the wrapper preserves the completeness flag')
})

test('the wrapper forwards the caller options to the real discovery pass', async () => {
  const seen = []
  const registry = {
    async collect(options) {
      seen.push(options)
      return { entries: new Map(), cacheable: true }
    },
  }
  apply(fakeContext(registry), { ...none(), enabled: true, disabledSkills: ['office'] })
  const options = { cwd: '/tmp/project', scope: 'agent' }
  await registry.collect(options)
  assert.deepEqual(seen, [options])
})

test('disposing the plugin restores the original collect()', async () => {
  const registry = fakeRegistry([
    { name: 'office', provider: 'dsh-office', source: 'bundled' },
    { name: 'grilling', provider: 'filesystem', source: 'user-agents' },
  ])
  const ctx = fakeContext(registry)
  const original = registry.collect
  apply(ctx, { ...none(), enabled: true, disabledProviders: ['dsh-office'] })
  assert.notEqual(registry.collect, original)
  assert.deepEqual(await names(registry), ['grilling'])
  for (const dispose of ctx.disposers) dispose()
  assert.equal(registry.collect, original)
  assert.deepEqual(await names(registry), ['grilling', 'office'])
})

test('a disabled plugin does not touch the registry', () => {
  const registry = fakeRegistry([])
  const original = registry.collect
  apply(fakeContext(registry), { ...none(), enabled: false })
  assert.equal(registry.collect, original)
})

test('apply rejects a registry without collect() instead of failing later', () => {
  const ctx = fakeContext({})
  assert.throws(() => apply(ctx, { ...none(), enabled: true }), /exposes no collect\(\)/u)
})

test('apply rejects an absent skills service', () => {
  assert.throws(() => apply({ logger: { debug() {} }, effect() {} }, { ...none(), enabled: true }), /skills service is absent/u)
})

test('apply rejects an unusable configuration before wrapping anything', () => {
  const registry = fakeRegistry([])
  const original = registry.collect
  assert.throws(
    () => apply(fakeContext(registry), { ...none(), enabled: true, disabledSkills: [''] }),
    /empty pattern/u,
  )
  assert.equal(registry.collect, original)
})

test('a catalog entry missing a selector field fails loudly', async () => {
  const registry = {
    async collect() {
      return { entries: new Map([['office', { candidate: { name: 'office' } }]]) }
    },
  }
  apply(fakeContext(registry), { ...none(), enabled: true, disabledProviders: ['dsh-office'] })
  await assert.rejects(() => registry.collect({}), /no provider/u)
})
