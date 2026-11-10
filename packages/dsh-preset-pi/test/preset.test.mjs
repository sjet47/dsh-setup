import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { parse } from 'yaml'

/**
 * The bundle is configuration only, so the tests read the patch the Loader will
 * apply and assert its shape. `!!js` scalars carry Loader expressions; the
 * custom tag keeps them as strings so the parse stays side-effect free.
 */
const text = readFileSync(new URL('../cordis.patch.yml', import.meta.url), 'utf8')
const doc = parse(text, {
  customTags: [{ tag: 'tag:yaml.org,2002:js', resolve: (value) => String(value) }],
})

/** Rows in document order, depth-first, including group children. */
function flatten(rows) {
  const out = []
  for (const row of rows ?? []) {
    out.push(row)
    if (row.group === true) out.push(...flatten(row.config))
  }
  return out
}

const inserted = doc?.[0]?.insert ?? []
const preset = inserted[0]
const rows = flatten(preset?.config?.plugins)

test('the bundle inserts exactly one agent preset declaration', () => {
  assert.equal(doc.length, 1)
  assert.equal(inserted.length, 1)
  assert.equal(preset.id, 'preset-pi')
  assert.equal(preset.name, '@deepseek-ai/dsh-agent-preset')
  assert.equal(preset.config.id, 'pi')
  assert.equal(preset.config.name, 'Pi')
  assert.equal(typeof preset.config.order, 'number')
  assert.ok(preset.config.description.length > 0)
  assert.ok(Array.isArray(preset.config.plugins))
})

test('the preset composes the standard task tools', () => {
  const required = [
    '@deepseek-ai/dsh-persona',
    '@deepseek-ai/dsh-agent-instructions',
    '@deepseek-ai/dsh-time-context',
    '@deepseek-ai/dsh-tool-bash',
    '@deepseek-ai/dsh-tool-pwsh',
    '@deepseek-ai/dsh-tool-fs',
    '@deepseek-ai/dsh-tool-fs-search',
    '@deepseek-ai/dsh-tool-jobs',
    '@deepseek-ai/dsh-tool-schedule',
    '@deepseek-ai/dsh-tool-ask-user',
    '@deepseek-ai/dsh-tool-todo',
    '@deepseek-ai/dsh-tool-web',
    '@deepseek-ai/dsh-tool-present',
  ]
  const names = new Set(rows.map((row) => row.name))
  for (const name of required) assert.ok(names.has(name), `${name} is missing`)
})

test('the filesystem tools keep the standard capability switches', () => {
  const fs = rows.find((row) => row.id === 'tool-fs')
  assert.equal(fs.config.applyPatch, false)
  const bash = rows.find((row) => row.id === 'tool-bash')
  assert.equal(bash.disabled, "process.platform === 'win32'")
  const pwsh = rows.find((row) => row.id === 'tool-pwsh')
  assert.equal(pwsh.disabled, "process.platform !== 'win32'")
})

test('skills live in a preset-owned isolation realm', () => {
  const group = rows.find((row) => row.id === 'skills')
  assert.ok(group, 'the skills group is missing')
  assert.equal(group.group, true)
  assert.deepEqual(group.isolate, { skills: true })
  assert.deepEqual(
    group.config.map((row) => [row.id, row.name]),
    [
      ['skill-registry', '@deepseek-ai/dsh-skill'],
      ['skill-filesystem', '@deepseek-ai/dsh-skill-filesystem'],
      ['tool-skill', '@deepseek-ai/dsh-tool-skill'],
    ],
  )
})

test('no app-bundled skill provider can be reached through the preset', () => {
  const bundled = [
    '@deepseek-ai/dsh-skill-office',
    '@deepseek-ai/dsh-skill-badge',
    '@deepseek-ai/dsh-creation-recommendations',
    '@deepseek-ai/dsh-plugin-recommendations',
  ]
  for (const row of rows) {
    for (const name of bundled) assert.notEqual(row.name, name)
  }
})

test('planning, compaction, and delegation stay isolated like Standard mode', () => {
  const isolateOf = (id) => rows.find((row) => row.id === id)?.isolate
  assert.deepEqual(isolateOf('planning'), { planMode: true })
  assert.deepEqual(isolateOf('compaction'), { compaction: true, toolResultPruner: true })
  assert.deepEqual(isolateOf('delegation'), { workflowEngine: true })
})

test('delegation carries both subagent providers and the workflow engine', () => {
  const delegation = rows.find((row) => row.id === 'delegation')
  const byId = (id) => delegation.config.find((row) => row.id === id)
  assert.equal(byId('tool-subagent').config.toolName, 'subagent')
  assert.equal(byId('tool-subagent').config.provider, 'spawn')
  assert.equal(byId('tool-subagent-fork').config.toolName, 'subagent_fork')
  assert.equal(byId('tool-subagent-fork').config.provider, 'fork')
  assert.equal(byId('workflow-ptc').name, '@deepseek-ai/dsh-workflow-ptc')
  assert.equal(byId('tool-workflow').name, '@deepseek-ai/dsh-tool-workflow')
})

test('display resources ship for the Plugins page', () => {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml')
  assert.equal(pkg.engines.dsh, '^0.2.1-rc.3')
  for (const locale of ['en', 'zh']) {
    const copy = JSON.parse(readFileSync(new URL(`../locale/${locale}.json`, import.meta.url), 'utf8'))
    assert.ok(copy.meta.title.length > 0)
    assert.ok(copy.meta.description.length > 0)
  }
})
