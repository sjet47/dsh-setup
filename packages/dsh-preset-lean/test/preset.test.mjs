import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

/**
 * The bundle is configuration only, so the tests read the patch the Loader will
 * apply and assert its shape. `!!js` scalars carry Loader expressions; those rows
 * are matched textually instead of parsed, keeping the test dependency-free.
 */
const text = readFileSync(new URL('../cordis.patch.yml', import.meta.url), 'utf8')

/** Every `id:` / `name:` pair of an ordinary plugin row, in document order. */
const rowPattern = /^ {6,}(- )?id: (\S+)\n(?:.*\n)*? {6,}name: '([^']+)'/gmu

const ids = [...text.matchAll(/^ {4,6}- id: (\S+)$/gmu)].map((match) => match[1])

/** Whether the patch names a plugin package anywhere. */
const mentions = (name) => new RegExp(`name: '${name.replaceAll('/', '\\/')}'`, 'u').test(text)

test('the bundle inserts exactly one agent preset declaration', () => {
  assert.equal((text.match(/^- insert:$/gmu) ?? []).length, 1)
  assert.match(text, /^ {4}- id: preset-lean$/mu)
  assert.match(text, /^ {6}name: '@deepseek-ai\/dsh-agent-preset'$/mu)
  assert.match(text, /^ {8}id: lean$/mu)
  assert.match(text, /^ {8}name: Lean$/mu)
  assert.match(text, /^ {8}order: 2$/mu)
})

test('the preset keeps the tools the trim left in place', () => {
  for (const name of [
    '@deepseek-ai/dsh-persona',
    '@deepseek-ai/dsh-agent-instructions',
    '@deepseek-ai/dsh-time-context',
    '@deepseek-ai/dsh-tool-bash',
    '@deepseek-ai/dsh-tool-pwsh',
    '@deepseek-ai/dsh-tool-fs',
    '@deepseek-ai/dsh-tool-jobs',
    '@deepseek-ai/dsh-tool-schedule',
    '@deepseek-ai/dsh-skill',
    '@deepseek-ai/dsh-skill-filesystem',
    '@deepseek-ai/dsh-tool-skill',
    '@deepseek-ai/dsh-tool-subagent-control',
    '@deepseek-ai/dsh-tool-subagent',
    '@deepseek-ai/dsh-workflow-ptc',
    '@deepseek-ai/dsh-tool-workflow',
    '@deepseek-ai/dsh-tool-ask-user',
    '@deepseek-ai/dsh-tool-web',
    '@deepseek-ai/dsh-tool-present',
  ]) {
    assert.ok(mentions(name), `${name} should still be composed`)
  }
})

test('the five trimmed rows are gone', () => {
  // 1. glob/grep
  assert.equal(mentions('@deepseek-ai/dsh-tool-fs-search'), false)
  // 4. goals
  assert.equal(mentions('@deepseek-ai/dsh-tool-goal'), false)
  assert.equal(mentions('@deepseek-ai/dsh-command-goal'), false)
  // 5. plan mode
  assert.equal(mentions('@deepseek-ai/dsh-plan-mode'), false)
  assert.equal(mentions('planning'), false)
  // 9. todo
  assert.equal(mentions('@deepseek-ai/dsh-tool-todo'), false)
  // 13. plugin management
  assert.equal(mentions('@deepseek-ai/dsh-plugin-manager/tools'), false)
  assert.equal(mentions('@deepseek-ai/dsh-plugin-market/tools'), false)
})

test('no tool row from the trimmed list survives', () => {
  for (const rowId of ['tool-fs-search', 'tool-goal', 'command-goal', 'planning', 'tool-todo', 'tool-plugin-manager', 'tool-plugin-market']) {
    assert.ok(!ids.includes(rowId), `row ${rowId} should be absent`)
  }
})

test('skills keep the tool but run in a preset-owned registry', () => {
  assert.match(text, /^ {10}- id: skills$/mu)
  assert.match(text, /^ {12}group: true$/mu)
  assert.match(text, /^ {12}isolate:\n {14}skills: true$/mu)
  const group = text.slice(text.indexOf('- id: skills'), text.indexOf('- id: compaction'))
  assert.match(group, /name: '@deepseek-ai\/dsh-skill'$/mu)
  assert.match(group, /name: '@deepseek-ai\/dsh-skill-filesystem'$/mu)
  assert.match(group, /name: '@deepseek-ai\/dsh-tool-skill'$/mu)
})

test('no app-bundled skill provider is reachable from the preset', () => {
  for (const name of ['@deepseek-ai/dsh-skill-office', '@deepseek-ai/dsh-skill-badge']) {
    assert.equal(mentions(name), false)
  }
})

test('compaction and delegation keep Standard isolation and their sub-rows', () => {
  assert.match(text, /isolate:\n {14}compaction: true\n {14}toolResultPruner: true/u)
  assert.match(text, /isolate:\n {14}workflowEngine: true/u)
  const delegation = text.slice(text.indexOf('- id: delegation'), text.indexOf('- id: tool-ask-user'))
  for (const id of ['tool-subagent-control', 'tool-subagent', 'tool-subagent-fork', 'workflow-ptc', 'tool-workflow']) {
    assert.match(delegation, new RegExp(`- id: ${id}$`, 'mu'))
  }
})

test('subagent rows keep the tool names Standard uses', () => {
  assert.match(text, /toolName: subagent$/mu)
  assert.match(text, /toolName: subagent_fork$/mu)
  assert.match(text, /modelDiscovery: true$/mu)
})

test('display resources ship for the Plugins page', () => {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  assert.equal(pkg.name, 'dsh-preset-lean')
  assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml')
  assert.equal(pkg.engines.dsh, '^0.2.1-rc.3')
  for (const locale of ['en', 'zh']) {
    const copy = JSON.parse(readFileSync(new URL(`../locale/${locale}.json`, import.meta.url), 'utf8'))
    assert.ok(copy.meta.title.length > 0)
    assert.ok(copy.meta.description.length > 0)
  }
})
