'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'textfx-intervention-pipeline-'))
process.env.TEXTFX_CREATIVE_MEMORY_PATH = path.join(tempRoot, 'creative-memory.json')
process.env.TEXTFX_AGENT_DATA_DIR = path.join(tempRoot, 'agent-state')
const { runAgentWithDependencies } = require('../dist/agent/agent-service.js')

function concept(title) {
  return {
    title,
    tagline: `${title} tagline`,
    coreIdea: `${title} core idea`,
    visualNotes: 'A filmable image',
    creativeDevice: 'A reversible visual rule',
    emotionalArc: 'Tension then relief',
    targetParadox: 'People want change but fear losing what makes them themselves',
  }
}

function candidate(id, title, score) {
  return { id, lens: title, concept: concept(title), score, rationale: ['Fixture'], origin: 'seed', parentIds: [], generation: 0 }
}

function dependencies(options = {}) {
  const candidates = [candidate('seed-a', 'Human Truth', 82), candidate('seed-b', 'System Reversal', 80), candidate('seed-c', 'Unexpected Analogy', 78)]
  const provider = { generateCreativeText: async () => { throw new Error('The fixture must not call a live provider') } }
  return {
    candidates,
    skipConfigurationCheck: true,
    runtime: { mode: 'Groq', provider, providerConfig: null },
    createExecutionPlan: async () => ({ summary: 'Fixture plan', steps: ['Create'], acceptanceCriteria: ['Complete'], risks: [], estimatedMinutes: 1, mode: 'Groq' }),
    generateInsight: async () => ({ mainInsight: 'People want change but fear losing what makes them themselves', lateralThinkingBreakdown: {}, constraints: [], opportunities: [], metaphoricFraming: 'Fixture', emotionalTruth: 'Fixture', creativeMethod: 'Fixture' }),
    discoverConcepts: async () => ({ candidates, selected: candidates[0], strategy: 'multi-lens-v1' }),
    metabolizeIdeas: async seeds => ({ candidates: seeds, offspring: [], events: [] }),
    regulateCreativeEntropy: async ({ candidates: incoming }) => ({ candidates: incoming, report: { diversityScore: 0.75, maxSimilarity: 0.25, threshold: 0.68, action: 'unchanged', candidateCount: incoming.length, antiTasteLessonIds: [], notes: [] } }),
    judgeConceptCandidates: async ({ candidates: incoming }) => ({
      source: 'model', selectedCandidateId: options.selectedCandidateId || 'seed-b', summary: 'Fixture selection', rubric: [],
      reviews: incoming.map(item => ({ candidateId: item.id, score: 80, verdict: item.id === (options.selectedCandidateId || 'seed-b') ? 'advance' : 'revise', rationale: ['Fixture'], strengths: ['Fixture'], weaknesses: ['Fixture'], nextActions: ['Fixture'] })),
    }),
    writeScript: async selected => ({ script: `${selected.title} script`, beats: ['one', 'two', 'three'], cameraLanguage: 'fixture', narrativeStrategy: 'fixture', emotionalTurning: 'fixture', lateralThinkingTechniques: ['fixture'] }),
    reviewCreativeScript: async ({ concept: selected }) => ({ source: 'model', score: 85, verdict: 'ready', criterionScores: { goalAlignment: 85, originality: 85, emotionalArc: 85, visualSpecificity: 85, clarityAndPacing: 85, conceptIntegrity: 85 }, strengths: ['Fixture'], weaknesses: [], revisionBrief: [], summary: selected.title }),
  }
}

function withFlag(value, fn) {
  const prior = process.env.TEXTFX_ENABLE_CREATIVE_INTERVENTION
  if (value === undefined) delete process.env.TEXTFX_ENABLE_CREATIVE_INTERVENTION
  else process.env.TEXTFX_ENABLE_CREATIVE_INTERVENTION = value
  return Promise.resolve().then(fn).finally(() => {
    if (prior === undefined) delete process.env.TEXTFX_ENABLE_CREATIVE_INTERVENTION
    else process.env.TEXTFX_ENABLE_CREATIVE_INTERVENTION = prior
  })
}

const request = { goal: 'Create a memorable launch film', brief: 'Audience: curious people. Show the tension between wanting change and fearing it.', language: 'en' }

 test('disabled by default: no intervention call and production selection/pool remain unchanged', async () => withFlag(undefined, async () => {
  const deps = dependencies()
  let interventionCalls = 0
  deps.creativeInterventionSearch = async () => { interventionCalls++; throw new Error('must not run') }
  const result = await runAgentWithDependencies(request, deps)
  assert.equal(interventionCalls, 0)
  assert.equal(result.creativeInterventionExperiment, undefined)
  assert.equal(result.creativeIR.concept.title, 'System Reversal')
  assert.deepEqual(result.creativeIR.discovery.candidates.map(item => item.id), ['seed-a', 'seed-b', 'seed-c'])
}))

test('enabled path records a shadow result but does not add candidates or change Court selection', async () => withFlag('true', async () => {
  const deps = dependencies()
  let interventionCalls = 0
  deps.creativeInterventionSearch = async args => {
    interventionCalls++
    assert.equal(args.source.candidateId, 'seed-a')
    return { status: 'accepted', runId: args.source.runId, sourceCandidateId: args.source.candidateId, message: 'fixture-only result' }
  }
  const result = await runAgentWithDependencies(request, deps)
  assert.equal(interventionCalls, 1)
  assert.equal(result.creativeInterventionExperiment.status, 'accepted')
  assert.equal(result.creativeIR.concept.title, 'System Reversal')
  assert.deepEqual(result.creativeIR.discovery.candidates.map(item => item.id), ['seed-a', 'seed-b', 'seed-c'])
  assert.equal(result.creativeIR.court.selectedCandidateId, 'seed-b')
}))

test('enabled-path exception is isolated and does not affect Court selection or disclose provider details', async () => withFlag('true', async () => {
  const deps = dependencies()
  deps.creativeInterventionSearch = async () => { throw new Error('secret provider detail must not escape') }
  const result = await runAgentWithDependencies(request, deps)
  assert.equal(result.creativeInterventionExperiment.status, 'failed')
  assert.doesNotMatch(result.creativeInterventionExperiment.message, /secret provider detail/)
  assert.equal(result.creativeIR.concept.title, 'System Reversal')
  assert.deepEqual(result.creativeIR.discovery.candidates.map(item => item.id), ['seed-a', 'seed-b', 'seed-c'])
  assert.equal(result.creativeIR.court.selectedCandidateId, 'seed-b')
}))

test('temporary pipeline state is cleaned up', () => {
  fs.rmSync(tempRoot, { recursive: true, force: true })
  assert.equal(fs.existsSync(tempRoot), false)
})
