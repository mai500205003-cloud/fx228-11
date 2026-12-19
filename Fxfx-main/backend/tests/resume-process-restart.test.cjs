'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { spawn } = require('node:child_process')

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'textfx-resume-restart-'))
process.env.TEXTFX_AGENT_DATA_DIR = path.join(tempRoot, 'agent-state')

const childScript = String.raw`
const fs = require('node:fs');
const crypto = require('node:crypto');
process.env.TEXTFX_AGENT_DATA_DIR = process.argv[1];
process.env.TEXTFX_AGENT_DATA_DIR = process.argv[1];
process.env.TEXTFX_CREATIVE_MEMORY_PATH = require('node:path').join(process.argv[1], 'memory.json');
process.env.TEXTFX_CANDIDATE_ARCHIVE_PATH = require('node:path').join(process.argv[1], 'candidates.json');
process.env.AI_PROVIDER = 'groq';
process.env.GROQ_API_KEY = 'offline-fake-key';
process.env.GROQ_MODEL = 'openai/gpt-oss-120b';
global.fetch = async (url, options) => new Response(JSON.stringify({
  model: 'openai/gpt-oss-120b',
  choices: [{ message: { content: 'offline fake response' }, finish_reason: 'stop' }],
  usage: { prompt_tokens: 10, completion_tokens: 4 },
}), { status: 200, headers: { 'Content-Type': 'application/json' } });

const path = require('node:path');
const service = require(path.join(process.cwd(), 'dist', 'agent', 'agent-service.js'));
const checkpointStore = require(path.join(process.cwd(), 'dist', 'agent', 'agent-operation-checkpoint-store.js'));
const gateway = require(path.join(process.cwd(), 'dist', 'gateway', 'llm-gateway.js'));
const runStore = require(path.join(process.cwd(), 'dist', 'agent', 'agent-run-store.js'));

const counters = { insight: 0, discovery: 0, metabolism: 0, entropy: 0, court: 0, script: 0, review: 0, gateway: 0 };

function candidate(id, title) {
  return {
    id, lens: title, lensId: 'fixture', version: 1, runId: 'fixture-run',
    promptVersion: '1.0.4',
    concept: { title, tagline: title + ' tagline', coreIdea: title + ' core', visualNotes: 'A visible image', creativeDevice: 'A reversible mechanism', emotionalArc: 'Tension then control', targetParadox: 'Choice within friction', lateralThinkingTechniques: ['reversal'] },
    score: 90, rationale: ['Fixture rationale'], origin: 'seed', parentIds: [], generation: 0,
  };
}

function stableFingerprint(value) {
  const normalize = item => Array.isArray(item)
    ? item.map(normalize)
    : item && typeof item === 'object'
      ? Object.fromEntries(Object.keys(item).sort().map(key => [key, normalize(item[key])]))
      : item;
  return crypto.createHash('sha256').update(JSON.stringify(normalize(value))).digest('hex');
}

function saveTechniqueCheckpoints(runId) {
  for (const [operationId, operationName] of [
    ['insight.technique.provocation', 'Provocation'],
    ['insight.technique.analogies', 'Analogy generation'],
    ['insight.technique.random-stimulus', 'Random-stimulus generation'],
    ['insight.technique.opposite-thinking', 'Opposite-thinking generation'],
    ['insight.technique.constraint-reversal', 'Constraint-reversal generation'],
  ]) {
    const existing = checkpointStore.getOperationCheckpoint(runId, operationId);
    if (existing?.status === 'completed') continue;
    const identity = {
      runId, operationId, operationVersion: '2.0.0', stage: 'insight', operationName,
      inputFingerprint: 'a'.repeat(64), promptFingerprint: 'b'.repeat(64),
      provider: 'Groq', model: 'openai/gpt-oss-120b',
      dependencyFingerprints: { input: 'a'.repeat(64) },
    };
    if (!existing) {
      checkpointStore.saveOperationCheckpoint({ schemaVersion: 1, ...identity, status: 'pending', updatedAt: new Date().toISOString() });
      checkpointStore.saveOperationCheckpoint({ schemaVersion: 1, ...identity, status: 'in_progress', updatedAt: new Date().toISOString() });
    } else if (existing.status === 'pending') {
      checkpointStore.saveOperationCheckpoint({ schemaVersion: 1, ...identity, status: 'in_progress', updatedAt: new Date().toISOString() });
    }
    checkpointStore.saveOperationCheckpoint({
      schemaVersion: 1, ...identity, status: 'completed',
      output: { fixture: operationId },
      completionTimestamp: new Date().toISOString(),
      validationMetadata: { validator: 'fixture-validator-v1', valid: true, validatedAt: new Date().toISOString() },
      outputIntegrityHash: crypto.createHash('sha256').update(JSON.stringify({ fixture: operationId })).digest('hex'),
      gatewayCall: {
        requestId: 'fixture-' + operationId,
        provider: 'Groq', model: 'openai/gpt-oss-120b', task: 'candidate-generation',
        status: 'succeeded', attemptCount: 1, chargedCostUsd: 0.001,
        recordedAt: new Date().toISOString(),
      },
      updatedAt: new Date().toISOString(),
    });
  }
  const synthesisId = 'insight.synthesis';
  const synthesisExisting = checkpointStore.getOperationCheckpoint(runId, synthesisId);
  if (synthesisExisting?.status !== 'completed') {
  const identity = {
    runId, operationId: synthesisId, operationVersion: '2.0.0', stage: 'insight', operationName: 'Insight synthesis',
    inputFingerprint: 'c'.repeat(64), promptFingerprint: 'd'.repeat(64),
    provider: 'Groq', model: 'openai/gpt-oss-120b',
  };
  if (!synthesisExisting) {
    checkpointStore.saveOperationCheckpoint({ schemaVersion: 1, ...identity, status: 'pending', updatedAt: new Date().toISOString() });
    checkpointStore.saveOperationCheckpoint({ schemaVersion: 1, ...identity, status: 'in_progress', updatedAt: new Date().toISOString() });
  } else if (synthesisExisting.status === 'pending') {
    checkpointStore.saveOperationCheckpoint({ schemaVersion: 1, ...identity, status: 'in_progress', updatedAt: new Date().toISOString() });
  }
  checkpointStore.saveOperationCheckpoint({
    schemaVersion: 1, ...identity, status: 'completed',
    output: { synthesizedInsight: 'Fixture synthesis', creativeBreakthrough: 'Fixture breakthrough' },
    completionTimestamp: new Date().toISOString(),
    validationMetadata: { validator: 'fixture-synthesis-v1', valid: true, validatedAt: new Date().toISOString() },
    outputIntegrityHash: crypto.createHash('sha256').update(JSON.stringify({ creativeBreakthrough: 'Fixture breakthrough', synthesizedInsight: 'Fixture synthesis' })).digest('hex'),
    updatedAt: new Date().toISOString(),
  });
  }
}

const request = {
  goal: 'Create a small-moment-of-control campaign',
  brief: 'Product: Refillable water bottle. Audience: Cairo commuters.',
  language: 'en',
  provider: 'groq',
  model: 'openai/gpt-oss-120b',
  executionPolicy: 'single-attempt',
};

function insightFixture() {
  return {
    mainInsight: 'A refill is a small moment of control.',
    lateralThinkingBreakdown: {
      synthesisStatus: 'success',
      debateStatus: 'success',
      visualPromptStatus: 'provider',
      techniqueStatus: Object.fromEntries(['provocation','analogies','randomStimulus','oppositeThinking','constraintReversal'].map(key => [key, { status: 'success' }])),
    },
    constraints: [], opportunities: ['A visible refill moment'], metaphoricFraming: 'A pause', emotionalTruth: 'Control', creativeMethod: 'Fixture',
  };
}

function resumeFingerprint() {
  const normalized = {
    goal: 'Create a small-moment-of-control campaign',
    brief: 'Product: Refillable water bottle. Audience: Cairo commuters.',
    language: 'en',
    provider: 'groq',
    model: 'openai/gpt-oss-120b',
    executionPolicy: 'single-attempt',
  };
  const normalize = value => Array.isArray(value)
    ? value.map(normalize)
    : value && typeof value === 'object'
      ? Object.fromEntries(Object.keys(value).sort().map(key => [key, normalize(value[key])]))
      : value;
  return crypto.createHash('sha256').update(JSON.stringify(normalize(normalized))).digest('hex');
}

const first = process.argv[2] === '1';
const resumeRunId = process.argv[3];
const deps = {
  skipConfigurationCheck: true,
  runtime: { mode: 'Groq', provider: gateway, providerConfig: null },
  createExecutionPlan: async (_goal, _brief, _runtime, context) => {
    saveTechniqueCheckpoints(context.runId);
    process.stdout.write(JSON.stringify({ mode: 'started', runId: context.runId }) + String.fromCharCode(10));
    const plan = { summary: 'Fixture plan', steps: ['Discover', 'Create'], acceptanceCriteria: ['Valid artifact'], risks: [], estimatedMinutes: 1, mode: 'Groq' };
    runStore.persistAgentRun({
      runId: context.runId,
      goal: 'Create a small-moment-of-control campaign',
      brief: 'Product: Refillable water bottle. Audience: Cairo commuters.',
      sourceBrief: 'Product: Refillable water bottle. Audience: Cairo commuters.',
      requestFingerprint: resumeFingerprint(),
      budgetLimits: { runUsd: 10, callUsd: 0.5, combinedUsd: 16 },
      mode: 'Groq',
      status: 'interrupted',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      trace: [],
      runtime: { mode: 'Groq', timestamp: new Date().toISOString() },
      plan,
    });
    const inputFingerprint = stableFingerprint({
      goal: 'Create a small-moment-of-control campaign',
      brief: 'Product: Refillable water bottle. Audience: Cairo commuters.',
      language: 'en',
    });
    const dependencyFingerprint = stableFingerprint({
      promptVersion: '1.0.4',
      provider: 'Groq',
      model: 'openai/gpt-oss-120b',
    });
    checkpointStore.saveOperationCheckpoint({
      schemaVersion: 1,
      runId: context.runId,
      operationId: 'pipeline.planning',
      operationVersion: '2.0.0',
      stage: 'planning',
      operationName: 'Execution plan',
      inputFingerprint,
      promptFingerprint: dependencyFingerprint,
      provider: 'Groq',
      model: 'openai/gpt-oss-120b',
      dependencyFingerprints: { input: inputFingerprint, dependencies: dependencyFingerprint },
      status: 'completed',
      output: plan,
      completionTimestamp: new Date().toISOString(),
      validationMetadata: { validator: 'fixture-planning-v1', valid: true, validatedAt: new Date().toISOString() },
      outputIntegrityHash: stableFingerprint(plan),
      updatedAt: new Date().toISOString(),
    });
    process.exit(42);
  },
  generateInsight: async () => { counters.insight++; return insightFixture(); },
  discoverConcepts: async (_insight, context) => {
    counters.discovery++;
    const response = await gateway.callLLM('fake discovery generation', 'fake system', gateway.createGatewayBudgetContext(context.runId, {
      promptVersion: '1.0.4', executionPolicy: 'single-attempt', providerId: 'groq', model: 'openai/gpt-oss-120b',
      runBudgetUsd: 10, callBudgetUsd: 0.5, combinedBudgetUsd: 16,
    }));
    if (!response.text) throw new Error('Fake Gateway response missing');
    counters.gateway++;
    return { candidates: [candidate('candidate-a', 'Small Pause')], selected: candidate('candidate-a', 'Small Pause'), strategy: 'five-technique-v1', failedLenses: [] };
  },
  metabolizeIdeas: async seeds => {
    counters.metabolism++;
    return { candidates: seeds, offspring: [], events: [], denials: [] };
  },
  regulateCreativeEntropy: async ({ candidates }) => { counters.entropy++; return { candidates, report: { diversityScore: 80, maxSimilarity: 0.2, threshold: 0.68, action: 'unchanged', candidateCount: candidates.length, antiTasteLessonIds: [], notes: [] } }; },
  judgeConceptCandidates: async ({ candidates }) => { counters.court++; return { source: 'model', selectedCandidateId: candidates[0].id, summary: 'Fixture Court', rubric: ['Fit'], reviews: [{ candidateId: candidates[0].id, score: 90, criterionScores: { strategicRelevance: 90, originality: 90, humanInsight: 90, conceptualClarity: 90, brandFit: 90, emotionalResonance: 90, executionPotential: 90 }, verdict: 'advance', rationale: ['Fixture'], strengths: ['Clear'], weaknesses: [], nextActions: [] }] }; },
  mapConcept: async () => candidate('unused', 'Unused').concept,
  writeScript: async () => { counters.script++; return { script: 'A refill becomes a quiet pause.', beats: ['recognition', 'transformation', 'arrival'], cameraLanguage: 'Close-up then wide', narrativeStrategy: 'Visual reversal', emotionalTurning: 'Control', lateralThinkingTechniques: ['reversal'] }; },
  reviewCreativeScript: async () => { counters.review++; return { source: 'model', score: 90, verdict: 'ready', criterionScores: { goalAlignment: 90, originality: 90, emotionalArc: 90, visualSpecificity: 90, clarityAndPacing: 90, conceptIntegrity: 90 }, strengths: ['Clear'], weaknesses: [], revisionBrief: [], summary: 'Fixture ready', objections: [] }; },
};

(async () => {
  if (first) {
    const run = await service.runAgentWithDependencies(request, deps);
    saveTechniqueCheckpoints(run.runId);
    console.log(JSON.stringify({ mode: 'started', runId: run.runId, counters }));
  } else {
    const result = await service.resumeAgentRunWithDependencies(resumeRunId, request, deps);
    console.log(JSON.stringify({
      mode: 'resumed',
      runId: result.runId,
      status: result.status,
      counters,
      creativeIR: result.creativeIR ? {
        id: result.creativeIR.id,
        sourceBrief: result.creativeIR.intent.sourceBrief,
        selectedCandidateId: result.creativeIR.discovery.selectedCandidateId,
        modelApproved: result.creativeIR.evaluation.modelApproved,
        courtStatus: result.creativeIR.court.evaluationStatus,
      } : null,
    }));
  }
})().catch(error => {
  console.error(JSON.stringify({ error: error.message, code: error.code || null, runId: error.runId || null, stack: error.stack || null }));
  process.exitCode = 1;
});
`;

function spawnChild(mode, runId) {
  const args = ['-e', childScript, '--', path.join(tempRoot, 'agent-state'), mode, runId || '']
  return spawn(process.execPath, args, {
    cwd: path.resolve(__dirname, '..'),
    env: { ...process.env, TEXTFX_TEST_CRASH_CHILD: '1' },
  })
}

function readJsonLine(stdout) {
  const lines = stdout.trim().split(/\r?\n/).map(line => line.trim()).filter(Boolean)
  return lines.map(line => { try { return JSON.parse(line) } catch { return null } }).find(Boolean)
}

test('real process crash and fresh-process resume reuse completed pipeline operations', async t => {
  t.after(() => fs.rmSync(tempRoot, { recursive: true, force: true }))
  fs.mkdirSync(path.join(tempRoot, 'agent-state'), { recursive: true })

  const first = spawnChild('1')
  let firstStdout = ''
  let firstStderr = ''
  first.stdout.on('data', chunk => { firstStdout += chunk.toString() })
  first.stderr.on('data', chunk => { firstStderr += chunk.toString() })
  const started = await new Promise((resolve, reject) => {
    const timer = setInterval(() => {
      const line = readJsonLine(firstStdout)
      if (line?.mode === 'started') {
        clearInterval(timer)
        resolve(line)
      }
    }, 10)
    setTimeout(() => {
      clearInterval(timer)
      reject(new Error(`First child did not report a run ID\nstdout=${firstStdout}\nstderr=${firstStderr}`))
    }, 5000)
  })

  const planningPath = path.join(tempRoot, 'agent-state', 'operation-checkpoints', started.runId, 'pipeline.planning.json')
  const deadline = Date.now() + 3000
  while (!fs.existsSync(planningPath) && Date.now() < deadline) {
    await new Promise(resolve => setTimeout(resolve, 5))
  }
  assert.equal(fs.existsSync(planningPath), true, 'Planning checkpoint must exist before interruption')
  await new Promise(resolve => {
    if (first.exitCode !== null) return resolve()
    first.once('exit', resolve)
  })

  const second = spawnChild('2', started.runId)
  let secondStdout = ''
  let secondStderr = ''
  second.stdout.on('data', chunk => { secondStdout += chunk.toString() })
  second.stderr.on('data', chunk => { secondStderr += chunk.toString() })
  const resumed = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Resume child timeout\n${secondStderr}`)), 5000)
    second.on('exit', code => {
      clearTimeout(timer)
      if (code !== 0) return reject(new Error(`Resume child failed: ${code}\n${secondStderr}`))
      const line = readJsonLine(secondStdout)
      if (!line) return reject(new Error(`Resume child emitted no JSON\n${secondStdout}\n${secondStderr}`))
      resolve(line)
    })
  })

  assert.equal(resumed.runId, started.runId)
  assert.equal(resumed.status, 'done')
  assert.equal(resumed.creativeIR.id, started.runId)
  assert.equal(resumed.creativeIR.sourceBrief, 'Product: Refillable water bottle. Audience: Cairo commuters.')
  assert.equal(resumed.creativeIR.selectedCandidateId, 'candidate-a')
  assert.equal(resumed.counters.insight, 1)
  assert.equal(resumed.counters.discovery, 1)
  assert.equal(resumed.counters.metabolism, 1)
  assert.equal(resumed.counters.entropy, 1)
  assert.equal(resumed.counters.court, 1)
  assert.equal(resumed.counters.script, 1)
  assert.equal(resumed.counters.review, 1)
  assert.equal(resumed.counters.gateway, 1)
})
