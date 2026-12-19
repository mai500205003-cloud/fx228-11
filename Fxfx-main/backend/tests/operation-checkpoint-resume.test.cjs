'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { randomUUID } = require('node:crypto')

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'textfx-operation-checkpoints-'))
process.env.TEXTFX_AGENT_DATA_DIR = tempRoot

function checkpointModule() {
  const modulePath = require.resolve('../dist/agent/agent-operation-checkpoint-store.js')
  delete require.cache[modulePath]
  return require(modulePath)
}

test('operation checkpoints persist across module reload, reject stale fingerprints, and lock concurrent resumes', t => {
  t.after(() => fs.rmSync(tempRoot, { recursive: true, force: true }))
  const runId = randomUUID()
  let store = checkpointModule()
  const identity = {
    runId,
    operationId: 'insight.technique.provocation',
    stage: 'insight',
    operationName: 'Provocation',
    inputFingerprint: 'a'.repeat(64),
    promptFingerprint: 'b'.repeat(64),
  }

  store.saveOperationCheckpoint({ schemaVersion: 1, ...identity, status: 'pending', updatedAt: '2026-12-19T00:00:00.000Z' })
  store.saveOperationCheckpoint({ schemaVersion: 1, ...identity, status: 'in_progress', updatedAt: '2026-12-19T00:00:01.000Z' })
  store.saveOperationCheckpoint({
    schemaVersion: 1,
    ...identity,
    status: 'completed',
    output: { provocation: 'Reversal', reversal: 'Invert', opportunity: 'Choice', creativeInsight: 'A complete insight' },
    completionTimestamp: '2026-12-19T00:00:02.000Z',
    validationMetadata: { validator: 'test-validator-v1', valid: true, validatedAt: '2026-12-19T00:00:02.000Z' },
    updatedAt: '2026-12-19T00:00:02.000Z',
  })

  store = checkpointModule()
  const restored = store.getOperationCheckpoint(runId, identity.operationId)
  assert.equal(restored.status, 'completed')
  assert.equal(restored.output.creativeInsight, 'A complete insight')

  assert.throws(
    () => store.assertCheckpointIdentity(restored, { ...identity, inputFingerprint: 'c'.repeat(64) }),
    error => error.code === 'CHECKPOINT_FINGERPRINT_MISMATCH',
  )
  assert.throws(
    () => store.saveOperationCheckpoint({
      schemaVersion: 1,
      ...identity,
      status: 'completed',
      output: undefined,
      updatedAt: '2026-12-19T00:00:03.000Z',
    }),
    error => error.code === 'CHECKPOINT_INTEGRITY_ERROR' || error.code === 'CHECKPOINT_NOT_REUSABLE',
  )

  const release = store.acquireRunResumeLock(runId)
  assert.throws(() => store.acquireRunResumeLock(runId), error => error.code === 'RESUME_ALREADY_IN_PROGRESS')
  release()
  store.acquireRunResumeLock(runId)()
})

test('failed and indeterminate synthesis checkpoints cannot transition to pending or be replayed', t => {
  t.after(() => fs.rmSync(tempRoot, { recursive: true, force: true }))
  const runId = randomUUID()
  const store = checkpointModule()
  const identity = {
    runId,
    operationId: 'insight.synthesis',
    stage: 'insight',
    operationName: 'Insight synthesis',
    inputFingerprint: 'd'.repeat(64),
    promptFingerprint: 'e'.repeat(64),
  }
  store.saveOperationCheckpoint({ schemaVersion: 1, ...identity, status: 'pending', updatedAt: '2026-12-19T00:00:00.000Z' })
  store.saveOperationCheckpoint({ schemaVersion: 1, ...identity, status: 'in_progress', updatedAt: '2026-12-19T00:00:01.000Z' })
  store.saveOperationCheckpoint({
    schemaVersion: 1,
    ...identity,
    status: 'failed',
    failure: { disposition: 'provider-response', upstreamStatus: 503, providerErrorCode: 'UNAVAILABLE', attemptCount: 1 },
    updatedAt: '2026-12-19T00:00:02.000Z',
  })
  const failed = store.getOperationCheckpoint(runId, identity.operationId)
  assert.equal(failed.status, 'failed')
  assert.throws(
    () => store.saveOperationCheckpoint({ schemaVersion: 1, ...failed, status: 'pending', failure: undefined, updatedAt: '2026-12-19T00:00:03.000Z' }),
    error => error.code === 'CHECKPOINT_NOT_REUSABLE',
  )

  const indeterminateIdentity = { ...identity, operationId: 'insight.technique.analogies', operationName: 'Analogy generation' }
  store.saveOperationCheckpoint({ schemaVersion: 1, ...indeterminateIdentity, status: 'pending', updatedAt: '2026-12-19T00:00:00.000Z' })
  store.saveOperationCheckpoint({ schemaVersion: 1, ...indeterminateIdentity, status: 'in_progress', updatedAt: '2026-12-19T00:00:01.000Z' })
  store.saveOperationCheckpoint({
    schemaVersion: 1,
    ...indeterminateIdentity,
    status: 'indeterminate',
    failure: { disposition: 'process-restart-indeterminate' },
    updatedAt: '2026-12-19T00:00:02.000Z',
  })
  assert.throws(
    () => store.saveOperationCheckpoint({ schemaVersion: 1, ...store.getOperationCheckpoint(runId, indeterminateIdentity.operationId), status: 'pending', failure: undefined, updatedAt: '2026-12-19T00:00:03.000Z' }),
    error => error.code === 'CHECKPOINT_NOT_REUSABLE',
  )
})

test('complete pipeline stage coverage persists, restores, and rejects incompatible versions', t => {
  t.after(() => fs.rmSync(tempRoot, { recursive: true, force: true }))
  const runId = randomUUID()
  const store = checkpointModule()
  const stageIds = [
    'pipeline.planning',
    'insight.debate',
    'insight.visual-prompt',
    'pipeline.insight',
    'pipeline.discovery',
    'pipeline.metabolism',
    'pipeline.entropy',
    'pipeline.creative-court',
    'pipeline.concept-refinement',
    'pipeline.refinement-court',
    'pipeline.script',
    'pipeline.script-revision',
    'pipeline.script-review.initial',
    'pipeline.script-review.revised',
    'pipeline.counterfactual',
    'pipeline.creative-ir',
  ]
  for (const [index, operationId] of stageIds.entries()) {
    const timestamp = `2026-12-19T00:00:${String(index).padStart(2, '0')}.000Z`
    const identity = {
      runId,
      operationId,
      operationVersion: '2.0.0',
      stage: 'pipeline',
      operationName: operationId,
      inputFingerprint: 'a'.repeat(64),
      promptFingerprint: 'b'.repeat(64),
      dependencyFingerprints: { prior: 'c'.repeat(64) },
    }
    store.saveOperationCheckpoint({ schemaVersion: 1, ...identity, status: 'pending', updatedAt: timestamp })
    store.saveOperationCheckpoint({ schemaVersion: 1, ...identity, status: 'in_progress', updatedAt: timestamp })
    store.saveOperationCheckpoint({
      schemaVersion: 1,
      ...identity,
      status: 'completed',
      output: { operationId, complete: true },
      completionTimestamp: timestamp,
      validationMetadata: { validator: `${operationId}-validator-v1`, valid: true, validatedAt: timestamp },
      outputIntegrityHash: require('node:crypto').createHash('sha256').update(JSON.stringify({ complete: true, operationId })).digest('hex'),
      updatedAt: timestamp,
    })
  }

  const restored = store.listOperationCheckpoints(runId)
  assert.equal(restored.length, stageIds.length)
  assert.ok(restored.every(checkpoint => checkpoint.status === 'completed'))

  const stale = restored.find(checkpoint => checkpoint.operationId === 'pipeline.script')
  assert.throws(
    () => store.assertCheckpointIdentity(stale, {
      runId,
      operationId: 'pipeline.script',
      operationVersion: '9.0.0',
      stage: 'pipeline',
      operationName: 'pipeline.script',
      inputFingerprint: stale.inputFingerprint,
      promptFingerprint: stale.promptFingerprint,
      dependencyFingerprints: stale.dependencyFingerprints,
    }),
    error => error.code === 'CHECKPOINT_FINGERPRINT_MISMATCH',
  )

  const corruptPath = path.join(tempRoot, runId, 'pipeline.script.json')
  if (fs.existsSync(corruptPath)) fs.writeFileSync(corruptPath, '{not-json')
})

test('atomic interruption leaves the previous checkpoint valid and ignores partial temporaries', t => {
  t.after(() => fs.rmSync(tempRoot, { recursive: true, force: true }))
  const runId = randomUUID()
  const store = checkpointModule()
  const identity = {
    runId,
    operationId: 'pipeline.atomic-test',
    operationVersion: '2.0.0',
    stage: 'pipeline',
    operationName: 'Atomic test',
    inputFingerprint: 'f'.repeat(64),
    promptFingerprint: '1'.repeat(64),
  }
  store.saveOperationCheckpoint({ schemaVersion: 1, ...identity, status: 'pending', updatedAt: '2026-12-19T00:00:00.000Z' })
  store.saveOperationCheckpoint({ schemaVersion: 1, ...identity, status: 'in_progress', updatedAt: '2026-12-19T00:00:01.000Z' })
  store.saveOperationCheckpoint({
    schemaVersion: 1,
    ...identity,
    status: 'completed',
    output: { stable: 'valid-previous-output' },
    completionTimestamp: '2026-12-19T00:00:02.000Z',
    validationMetadata: { validator: 'atomic-validator-v1', valid: true, validatedAt: '2026-12-19T00:00:02.000Z' },
    outputIntegrityHash: require('node:crypto').createHash('sha256').update(JSON.stringify({ stable: 'valid-previous-output' })).digest('hex'),
    updatedAt: '2026-12-19T00:00:02.000Z',
  })

  const checkpointDirectory = path.join(tempRoot, 'operation-checkpoints', runId)
  fs.mkdirSync(checkpointDirectory, { recursive: true })
  const target = path.join(checkpointDirectory, 'pipeline.atomic-test.json')
  const partialTemporary = `${target}.partial.tmp`
  fs.writeFileSync(partialTemporary, '{"schemaVersion":1,"runId":"partial')

  assert.equal(store.getOperationCheckpoint(runId, identity.operationId).output.stable, 'valid-previous-output')
  assert.equal(store.listOperationCheckpoints(runId).length, 1)
  assert.equal(fs.existsSync(target), true)

  fs.writeFileSync(target, '{"schemaVersion":1,"runId":"corrupt')
  assert.throws(
    () => store.getOperationCheckpoint(runId, identity.operationId),
    error => error.code === 'CHECKPOINT_INTEGRITY_ERROR',
  )
})

test('budget restoration is idempotent and completed calls are not charged twice', t => {
  const runId = randomUUID()
  const gateway = require('../dist/gateway/llm-gateway.js')
  const call = {
    requestId: 'budget-request-one',
    runId,
    provider: 'Gemini',
    model: 'gemini-3.5-flash-lite',
    task: 'candidate-generation',
    stage: 'insight',
    operationId: 'insight.technique.provocation',
    operationName: 'Provocation',
    status: 'succeeded',
    chargedCostUsd: 0.002,
    retries: 0,
    attemptCount: 1,
    recordedAt: '2026-12-19T00:00:02.000Z',
  }

  gateway.restoreGatewayRunBudgetUsage(runId, [call, call], 10, 0.5, 16)
  const afterFirst = gateway.getGatewayStats().budgets
  gateway.restoreGatewayRunBudgetUsage(runId, [call, call], 10, 0.5, 16)
  const afterRepeat = gateway.getGatewayStats().budgets

  assert.ok(afterFirst.chargedUsd >= 0.002)
  assert.equal(afterRepeat.chargedUsd, afterFirst.chargedUsd)
})

test('completed lateral techniques are reused across a fresh process without Gateway calls', async t => {
  t.after(() => fs.rmSync(tempRoot, { recursive: true, force: true }))
  const lateralPath = require.resolve('../dist/modules/lateral-thinking-agent.js')
  delete require.cache[lateralPath]
  delete require.cache[require.resolve('../dist/agent/agent-operation-checkpoint-store.js')]
  const { synthesizeLateralThinking } = require('../dist/modules/lateral-thinking-agent.js')
  const runId = randomUUID()
  const calls = []

  const response = kind => {
    if (kind === 'synthesis') return { synthesizedInsight: 'A complete synthesis', creativeBreakthrough: 'A breakthrough' }
    if (kind === 'provocation') return { provocation: 'Reverse', reversal: 'Invert', opportunity: 'Control', creativeInsight: 'Small choice' }
    if (kind === 'analogy') return { analogies: [{ sourceField: 'Hospitality', sharedPrinciple: 'Care', application: 'Refilling', metaphor: 'A pause' }] }
    if (kind === 'random') return { randomWord: 'Doorway', forcedConnection: 'Arrival', visualMetaphor: 'A threshold', unexpectedAngle: 'Pause' }
    if (kind === 'opposite') return { extremePositive: 'Effortless', extremeNegative: 'Frustrating', desirableMiddle: 'A small pause', paradox: 'Choice' }
    if (kind === 'constraint') return { constraint: 'Time', reversal: 'Make time', opportunity: 'Pause', insight: 'Control' }
    if (kind === 'debate') return {
      voices: [
        { agent: 'Creative Rebel', stance: 'Reframe', sharpCritique: 'Specific', contribution: 'Choice' },
        { agent: 'Strategy Master', stance: 'Protect fit', sharpCritique: 'Ground it', contribution: 'Control' },
        { agent: 'Picky Client', stance: 'Demand clarity', sharpCritique: 'One idea', contribution: 'Pause' },
      ],
      conflictPoint: 'Choice',
      resolution: 'Pause',
      debateSummary: 'A pause',
      trendConnection: 'No trend',
      liveEventUsed: '',
      finalMasterpiece: { headline: 'Pause', tagline: 'Small control', coreIdea: 'Refill as pause', emotionalTruth: 'Control', creativeDevice: 'Reversal', visualNotes: 'A commuter refilling' },
    }
    return { midjourneyPrompt: 'A grounded commuter refilling a bottle in natural light.' }
  }

  const categorize = prompt => {
    if (prompt.includes('Synthesize these five lateral-thinking outputs')) return 'synthesis'
    if (prompt.includes('Use provocation')) return 'provocation'
    if (prompt.includes('cross-domain analogies')) return 'analogy'
    if (prompt.includes('unexpected random stimulus')) return 'random'
    if (prompt.includes('positive and negative extremes')) return 'opposite'
    if (prompt.includes('Turn the constraint itself')) return 'constraint'
    if (prompt.includes('Create a concise debate')) return 'debate'
    return 'visual'
  }

  const provider = {
    generateCreativeText: async (prompt, _system, config) => {
      const kind = categorize(prompt)
      calls.push(kind)
      return { text: JSON.stringify(response(kind)), provider: 'Gemini', model: 'gemini-3.5-flash-lite', requestId: randomUUID(), ...config }
    },
  }
  const context = {
    domain: 'innovation',
    problem: 'Make refilling feel like a small moment of personal control.',
    target: 'Cairo commuters',
    language: 'en',
    runId,
    promptVersion: '1.0.4',
    provider,
    providerConfig: { runId, executionPolicy: 'single-attempt', providerId: 'gemini', model: 'gemini-3.5-flash-lite', runBudgetUsd: 10, callBudgetUsd: 0.5 },
  }

  await synthesizeLateralThinking(context)
  const firstCounts = Object.fromEntries([...new Set(calls)].map(kind => [kind, calls.filter(item => item === kind).length]))
  assert.equal(firstCounts.provocation, 1)
  assert.equal(firstCounts.synthesis, 1)

  delete require.cache[lateralPath]
  delete require.cache[require.resolve('../dist/agent/agent-operation-checkpoint-store.js')]
  const restarted = require('../dist/modules/lateral-thinking-agent.js').synthesizeLateralThinking
  await restarted(context)

  assert.equal(calls.filter(kind => kind === 'provocation').length, 1)
  assert.equal(calls.filter(kind => kind === 'analogy').length, 1)
  assert.equal(calls.filter(kind => kind === 'random').length, 1)
  assert.equal(calls.filter(kind => kind === 'opposite').length, 1)
  assert.equal(calls.filter(kind => kind === 'constraint').length, 1)
  assert.equal(calls.filter(kind => kind === 'synthesis').length, 1)
})
