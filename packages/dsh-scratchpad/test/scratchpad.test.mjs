import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, rmSync, statSync } from 'node:fs'
import { apply, Config, SCRATCH_SHELL_VAR } from '../lib/index.js'
import { scratchpadDirFor, scratchpadRoot } from '../lib/paths.js'
import { buildPromptAppend } from '../lib/prompt.js'
import { makeContext } from '../../../test/fake-ctx.mjs'

const session = { id: `dsh-scratchpad-test-${Date.now()}`, header: { cwd: '/tmp' }, seq: 0 }
const expectedScratchDir = scratchpadDirFor(session.id, scratchpadRoot())

test('config exposes defaults', () => {
  const defaults = Config()
  assert.equal(defaults.enabled, true)
})

test('scratchpad dir is prepared with 0700 and injected without memory rules, commands, or HTTP routes', () => {
  const harness = makeContext(session)
  try {
    apply(harness.ctx)
    harness.emit('agent/created', { agent: harness.makeAgent(session.id) })

    assert.equal(existsSync(expectedScratchDir), true)
    assert.equal(statSync(expectedScratchDir).mode & 0o777, 0o700)

    assert.equal(harness.sections.length, 1)
    assert.equal(harness.sections[0].name, 'dsh-scratchpad:scratchpad')
    assert.equal(harness.sections[0].interpolate, false)

    const text = harness.sections[0].text()
    assert.ok(text.includes('# Scratchpad'))
    assert.ok(text.includes(expectedScratchDir))
    assert.ok(text.includes(`$${SCRATCH_SHELL_VAR}`))
    assert.ok(!text.includes('# Memory'))
    assert.ok(!text.includes('MEMORY.md'))

    assert.equal(harness.commands.size, 0)
    assert.equal(harness.routes.size, 0)
    assert.equal(harness.listeners.has('agent/pre-step'), false)
    assert.equal(harness.listeners.has('session/event'), false)
  } finally {
    rmSync(expectedScratchDir, { recursive: true, force: true })
  }
})

test('shellEnv resolves DSH_SCRATCHPAD_DIR for the owning agent', () => {
  const harness = makeContext(session)
  try {
    apply(harness.ctx)
    assert.equal(harness.shellContributors.length, 1)
    const contributor = harness.shellContributors[0]
    assert.ok(SCRATCH_SHELL_VAR in contributor.variables)

    assert.deepEqual(contributor.resolve({}), {})
    const env = contributor.resolve({ agent: { id: session.id } })
    assert.deepEqual(env, { [SCRATCH_SHELL_VAR]: expectedScratchDir })
    assert.equal(existsSync(expectedScratchDir), true)
  } finally {
    rmSync(expectedScratchDir, { recursive: true, force: true })
  }
})

test('disabled config suppresses prompt injection and shell env', () => {
  const disabledSessionId = `${session.id}-disabled`
  const disabledDir = scratchpadDirFor(disabledSessionId, scratchpadRoot())
  const harness = makeContext({ id: disabledSessionId, header: { cwd: '/tmp' }, seq: 0 })
  try {
    apply(harness.ctx, Config({ enabled: false }))
    harness.emit('agent/created', { agent: harness.makeAgent(disabledSessionId) })
    assert.equal(harness.sections.length, 0)
    assert.equal(existsSync(disabledDir), false)
    assert.deepEqual(harness.shellContributors[0].resolve({ agent: { id: disabledSessionId } }), {})
  } finally {
    rmSync(disabledDir, { recursive: true, force: true })
  }
})

test('unloading the plugin and disposing an agent clean up prompt sections', async () => {
  let disposed = 0
  const harness = makeContext(session)
  try {
    apply(harness.ctx)
    const agent = harness.makeAgent(session.id)
    agent.ctx.inject = (_deps, callback) => {
      const inner = []
      callback({
        systemPrompt: {
          section(section) {
            harness.sections.push(section)
            const off = () => {
              disposed += 1
            }
            inner.push(off)
            return off
          },
        },
      })
      return {
        async dispose() {
          for (const off of inner) off()
        },
      }
    }

    harness.emit('agent/created', { agent })
    assert.equal(disposed, 0)
    await harness.disposeAll()
    assert.equal(disposed, 1)
  } finally {
    rmSync(expectedScratchDir, { recursive: true, force: true })
  }
})

test('buildPromptAppend substitutes <SCRATCH_DIR> and omits memory guidance', () => {
  const block = buildPromptAppend('/tmp/dsh-scratchpad-1000/s1')
  assert.ok(block.startsWith('\n\n# Scratchpad'))
  assert.ok(block.includes('`/tmp/dsh-scratchpad-1000/s1`'))
  assert.ok(!block.includes('<SCRATCH_DIR>'))
  assert.ok(!block.includes('# Memory'))
})
