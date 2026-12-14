'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

process.env.TEXTFX_LINEAGE_DENIAL_ENABLED = 'true'

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'textfx-lineage-denial-'))
process.env.TEXTFX_CREATIVE_MEMORY_PATH = path.join(tempRoot, 'creative-memory.json')
process.env.TEXTFX_CANDIDATE_ARCHIVE_PATH = path.join(tempRoot, 'creative-candidates.json')
process.env.TEXTFX_AGENT_DATA_DIR = path.join(tempRoot, 'agent-state')

const {
  CREATIVE_IR_VERSION,
  createCreativeIR,
  validateCreativeIR,
  summarizeCreativeIR,
} = require('../dist/core/creative-ir.js')
const { discoverConcepts } = require('../dist/modules/discovery-engine.js')
const { metabolizeIdeas } = require('../dist/modules/idea-metabolism.js')
const conceptMapper = require('../dist/modules/concept-mapper.js')
const { regulateCreativeEntropy } = require('../dist/modules/creative-entropy.js')
const { judgeConceptCandidates } = require('../dist/modules/creative-court.js')
const {
  recordCandidateDecision,
  getCandidateArchive,
} = require('../dist/modules/candidate-archive.js')
const { runAgentWithDependencies } = require('../dist/agent/agent-service.js')

const BASE_BRIEF = [
  'Audience: daily commuters who worry about sudden data cutoff.',
  'PRODUCT FACT: Free usage alert triggers at 80% of monthly quota',
  'MUST PRESERVE: No automatic extra charges without user confirmation',
  'CONSTRAINT: Single subway station platform and two actors',
].join('\n')

const INSIGHT_FIXTURE = {
  mainInsight: 'Commuters want peace of mind without constantly checking a meter.',
  lateralThinkingBreakdown: {
    provocation: {
      provocation: 'What if your phone only spoke when it mattered?',
      reversal: 'Silence becomes the signal of safety.',
      opportunity: 'Replace constant checking with one calm milestone.',
      creativeInsight: 'Trust grows when interruptions are rare and honest.',
    },
    analogies: [
      {
        sourceField: 'Lighthouse beam',
        sharedPrinciple: 'Signals only at the threshold before shallow water',
        application: 'Alert once at 80% before cutoff',
        metaphor: 'Beacon before the reef',
      },
    ],
    randomStimulus: {
      randomWord: 'Hourglass',
      forcedConnection: 'Sand changes color before the last fifth drops',
      visualMetaphor: 'Amber sand shift',
      unexpectedAngle: 'Make remaining time tangible without numbers',
    },
    oppositeThinking: {
      extremePositive: 'Unlimited freedom',
      extremeNegative: 'Obsessive meter watching',
      desirableMiddle: 'Calm awareness at the 80% mark',
      paradox: 'Freedom comes from one timely boundary',
    },
    constraintReversal: {
      constraint: 'Cannot promise unlimited data',
      reversal: 'Turn the 80% boundary into the hero of trust',
      opportunity: 'Celebrate clear warning instead of hiding limits',
      insight: 'Transparency beats vague abundance',
    },
  },
  constraints: ['Single subway station platform and two actors'],
  opportunities: ['Turn the 80% alert into a calm human ritual'],
  metaphoricFraming: 'A lighthouse pulse before shallow water',
  emotionalTruth: 'People relax when a system warns them early instead of surprising them late.',
  creativeMethod: 'Provocation + Analogies + Random Stimulus + Opposite Thinking + Constraint Reversal',
}

function makeConcept(overrides = {}) {
  return {
    title: 'Calm Beacon',
    tagline: 'Know before the cutoff',
    coreIdea: 'Free usage alert triggers at 80% of monthly quota with no automatic extra charges without user confirmation.',
    visualNotes: 'Single subway station platform and two actors watching a warm amber train signal.',
    creativeDevice: 'A single threshold chime replaces obsessive battery-style checking.',
    emotionalArc: 'From anxious refreshing to calm trust.',
    targetParadox: 'People want uninterrupted freedom without watching a counter.',
    lateralThinkingTechniques: ['provocation'],
    ...overrides,
  }
}

function makeContext(overrides = {}) {
  return {
    domain: 'telecom',
    problem: BASE_BRIEF,
    target: 'Daily commuters who worry about sudden data cutoff',
    language: 'en',
    runId: 'run-lineage-fixture',
    promptVersion: '1.0.1',
    ...overrides,
  }
}

function makePlan() {
  return {
    summary: 'Fixture execution plan',
    steps: ['Insight', 'Discovery', 'Metabolism', 'Entropy', 'Court', 'Script'],
    acceptanceCriteria: ['Lineage preserved and product facts intact'],
    risks: ['Unverified claims must not be introduced'],
    estimatedMinutes: 3,
    mode: 'Groq',
  }
}

function makeScript(title = 'Calm Beacon') {
  return {
    script: `${title} 30-second spot with free usage alert triggers at 80% of monthly quota.`,
    beats: ['Commuter checks phone anxiously', '80% threshold chime lands calmly', 'No surprise charge confirmation'],
    cameraLanguage: 'Static medium shot then gentle push-in',
    narrativeStrategy: 'Threshold reversal',
    emotionalTurning: 'Anxiety gives way to relief',
    lateralThinkingTechniques: ['constraint-reversal'],
  }
}

function makeScriptReview(score = 86, verdict = 'ready') {
  return {
    source: 'model',
    score,
    verdict,
    criterionScores: {
      goalAlignment: score,
      originality: score,
      emotionalArc: score,
      visualSpecificity: score,
      clarityAndPacing: score,
      conceptIntegrity: score,
    },
    strengths: ['Preserves mandatory product facts cleanly'],
    weaknesses: [],
    revisionBrief: [],
    summary: 'Fixture script review',
  }
}

function ancestorChain(pool, candidateId) {
  const byId = new Map(pool.map(item => [item.id, item]))
  const visited = []
  const queue = [candidateId]
  const seen = new Set()
  while (queue.length) {
    const id = queue.shift()
    if (seen.has(id)) continue
    seen.add(id)
    const node = byId.get(id)
    if (!node) continue
    visited.push(node)
    for (const parentId of node.parentIds || []) {
      queue.push(parentId)
    }
  }
  return visited
}

// ── 1. Lineage tracking: Gen0 -> Gen1 -> Gen2 ────────────────────────────────

test('lineage tracking: discovery Gen0 -> metabolism Gen1 -> metabolism Gen2 preserves complete ancestor chain, CreativeIR summary, and archive history', async () => {
  const ctx = makeContext({ runId: 'run-gen0-gen1-gen2' })
  const gen0Concepts = [
    makeConcept({
      title: 'Subway Signal Pause',
      creativeDevice: 'The 80% usage alert marks the point before the monthly quota cutoff.',
      visualNotes: 'Two commuters see the current usage alert at one subway station platform.',
      lateralThinkingTechniques: ['provocation'],
    }),
    makeConcept({
      title: 'Quota Signal',
      creativeDevice: 'The current usage alert warns before the monthly data cutoff.',
      visualNotes: 'Two actors notice the 80% usage alert at one subway station platform.',
      lateralThinkingTechniques: ['random-stimulus'],
    }),
  ]

  let gen0Index = 0
  const discovery = await discoverConcepts(INSIGHT_FIXTURE, ctx, 2, async () => gen0Concepts[gen0Index++])
  assert.equal(discovery.candidates.length, 2)
  for (const seed of discovery.candidates) {
    assert.equal(seed.origin, 'seed')
    assert.deepEqual(seed.parentIds, [])
    assert.equal(seed.generation, 0)
  }

  const originalMapConcept = conceptMapper.mapConcept
  let step = 0
  conceptMapper.mapConcept = async () => {
    step++
    if (step === 1) {
      return makeConcept({
        title: 'Silent Turnstile Bell',
        tagline: 'One bell before the gate closes',
        coreIdea: 'Free usage alert triggers at 80% of monthly quota with no automatic extra charges without user confirmation, replacing constant screen checking with a single platform chime.',
        creativeDevice: 'Auditory milestone bell triggered solely at the 80% threshold.',
        emotionalArc: 'From restless checking to unhurried certainty.',
        lateralThinkingTechniques: ['mutation'],
      })
    }
    if (step === 2) {
      return makeConcept({
        title: 'Copper Beacon Rhythm',
        tagline: 'See the horizon before the bend',
        coreIdea: 'Combines copper ticket tinting and platform beacon light when free usage alert triggers at 80% of monthly quota, with no automatic extra charges without user confirmation.',
        creativeDevice: 'Dual visual horizon shift tied to threshold confirmation.',
        emotionalArc: 'From hidden anxiety to shared clarity.',
        lateralThinkingTechniques: ['crossover'],
      })
    }
    return makeConcept({
      title: 'Unchecked Pocket Echo',
      tagline: 'Stop checking, start riding',
      coreIdea: 'Reverses the assumption that users want dashboards: the app stays invisible until free usage alert triggers at 80% of monthly quota and locks billing with no automatic extra charges without user confirmation.',
      creativeDevice: 'Anti-dashboard disappearance until the single 80% boundary.',
      emotionalArc: 'From digital fatigue to effortless calm.',
      lateralThinkingTechniques: ['denial-reversal'],
    })
  }

  try {
    const gen1Result = await metabolizeIdeas(discovery.candidates, INSIGHT_FIXTURE, ctx, 2)
    assert.equal(gen1Result.offspring.length, 2)
    for (const child of gen1Result.offspring) {
      assert.equal(child.generation, 1)
      assert.ok(child.parentIds.length >= 1)
      assert.ok(child.parentIds.every(pid => discovery.candidates.some(seed => seed.id === pid)))
    }

    const gen2Result = await metabolizeIdeas(gen1Result.offspring, INSIGHT_FIXTURE, ctx, 1)
    assert.equal(gen2Result.offspring.length, 1)
    const gen2Child = gen2Result.offspring[0]
    assert.equal(gen2Child.generation, 2)
    assert.equal(gen2Child.origin, 'mutation')
    assert.ok(gen2Child.parentIds.every(pid => gen1Result.offspring.some(g1 => g1.id === pid)))

    const fullPool = [...discovery.candidates, ...gen1Result.offspring, ...gen2Result.offspring]
    const chain = ancestorChain(fullPool, gen2Child.id)
    assert.ok(chain.some(item => item.generation === 2 && item.id === gen2Child.id))
    assert.ok(chain.some(item => item.generation === 1 && gen2Child.parentIds.includes(item.id)))
    assert.ok(chain.some(item => item.generation === 0))

    const ir = createCreativeIR({
      id: ctx.runId,
      language: 'en',
      intent: { goal: 'Launch commuter trust film', brief: BASE_BRIEF },
      plan: makePlan(),
      insight: INSIGHT_FIXTURE,
      concept: gen2Child.concept,
      discovery: {
        strategy: 'five-technique-metabolism-entropy-v2',
        candidates: fullPool,
        selectedCandidateId: gen2Child.id,
        metabolism: {
          offspringIds: [...gen1Result.offspring, ...gen2Result.offspring].map(c => c.id),
          events: [...gen1Result.events, ...gen2Result.events],
        },
      },
      script: makeScript(gen2Child.concept.title),
      provenance: { provider: 'Groq', generatedAt: new Date().toISOString() },
    })

    validateCreativeIR(ir)
    assert.equal(ir.schemaVersion, CREATIVE_IR_VERSION)
    const summary = summarizeCreativeIR(ir)
    assert.equal(summary.conceptGenerations, 2)
    assert.equal(summary.offspringCount, 3)

    for (const candidate of fullPool) {
      recordCandidateDecision({
        runId: ctx.runId,
        candidate,
        decision: candidate.id === gen2Child.id ? 'accepted' : 'generated',
        reason: `Gen${candidate.generation} archived for lineage trace.`,
        source: candidate.generation === 0 ? 'discovery' : 'metabolism',
      })
    }
    const archived = getCandidateArchive(ctx.runId)
    assert.equal(archived.length, fullPool.length)
    const archivedGen2 = archived.find(entry => entry.candidateId === gen2Child.id)
    assert.equal(archivedGen2.candidate.generation, 2)
    assert.deepEqual(archivedGen2.candidate.parentIds, gen2Child.parentIds)
    assert.equal(archivedGen2.decision, 'accepted')
  } finally {
    conceptMapper.mapConcept = originalMapConcept
  }
})

test('TDD pipeline lineage gate: runAgentWithDependencies advances candidate pool to Gen2 when using discovery and metabolism', async () => {
  let conceptCall = 0
  const fakeProvider = {
    generateCreativeText: async (prompt) => {
      conceptCall++
      return {
        text: JSON.stringify(makeConcept({
          title: `Evolved Concept ${conceptCall}`,
          tagline: `Distinct angle ${conceptCall}`,
          coreIdea: `Free usage alert triggers at 80% of monthly quota with no automatic extra charges without user confirmation via mechanism ${conceptCall}.`,
          creativeDevice: `Novel mechanism delta-${conceptCall} breaking prior metaphor`,
          visualNotes: `Single subway station platform and two actors with visual cue ${conceptCall}.`,
          emotionalArc: `Shift ${conceptCall} from tension to relief`,
          targetParadox: `Paradox variant ${conceptCall}`,
          lateralThinkingTechniques: [`step-${conceptCall}`],
        })),
      }
    },
  }

  const result = await runAgentWithDependencies(
    { goal: 'Create commuter trust campaign', brief: BASE_BRIEF, language: 'en' },
    {
      skipConfigurationCheck: true,
      runtime: { mode: 'Groq', provider: fakeProvider, providerConfig: null },
      createExecutionPlan: async () => makePlan(),
      generateInsight: async () => INSIGHT_FIXTURE,
      regulateCreativeEntropy: async ({ candidates }) => ({
        candidates,
        report: {
          diversityScore: 82,
          maxSimilarity: 0.25,
          threshold: 0.68,
          action: 'not-needed',
          candidateCount: candidates.length,
          antiTasteLessonIds: [],
          notes: ['Fixture skipped regeneration'],
        },
      }),
      judgeConceptCandidates: async ({ candidates }) => ({
        source: 'model',
        selectedCandidateId: candidates[candidates.length - 1].id,
        summary: 'Selected highest evolved candidate.',
        rubric: ['Fit'],
        reviews: candidates.map((item, idx) => ({
          candidateId: item.id,
          score: idx === candidates.length - 1 ? 94 : 75,
          verdict: idx === candidates.length - 1 ? 'advance' : 'revise',
          rationale: ['Fixture evaluation'],
          strengths: ['Clear'],
          weaknesses: ['None'],
          nextActions: ['Proceed'],
        })),
      }),
      writeScript: async selected => makeScript(selected.title),
      reviewCreativeScript: async () => makeScriptReview(88, 'ready'),
    },
  )

  const maxGeneration = Math.max(...result.creativeIR.discovery.candidates.map(c => c.generation ?? 0))
  assert.ok(maxGeneration >= 2, `Expected Gen2 offspring in discovery.candidates, got max generation=${maxGeneration}`)
  assert.ok(summarizeCreativeIR(result.creativeIR).conceptGenerations >= 2)
})

// ── 2. Genuine creative evolution & anti-clone enforcement ───────────────────

test('creative evolution: metabolism passes anti-rephrasing instructions and scores genuinely novel offspring higher than near-clones', async () => {
  const ctx = makeContext({ runId: 'run-novelty-score' })
  const parentSeed = {
    id: 'seed-parent-1',
    lens: 'Provocation',
    lensId: 'provocation',
    version: 1,
    runId: ctx.runId,
    promptVersion: '1.0.1',
    concept: makeConcept(),
    score: 80,
    rationale: ['Seed'],
    origin: 'seed',
    parentIds: [],
    generation: 0,
  }

  const capturedTargets = []
  const capturedInsights = []
  const originalMapConcept = conceptMapper.mapConcept

  // First run: near-clone child
  conceptMapper.mapConcept = async (insightArg, childContext) => {
    capturedInsights.push(insightArg.mainInsight)
    capturedTargets.push(childContext.target)
    return makeConcept({ tagline: 'Know well before the cutoff' })
  }
  let cloneScore
  try {
    const cloneRun = await metabolizeIdeas([parentSeed], INSIGHT_FIXTURE, ctx, 1)
    cloneScore = cloneRun.offspring[0].score
  } finally {
    conceptMapper.mapConcept = originalMapConcept
  }

  assert.match(capturedInsights[0], /Do not merely rephrase it/)
  assert.match(capturedTargets[0], /Parent IDs: seed-parent-1/)

  // Second run: genuinely novel mechanism and visual execution
  conceptMapper.mapConcept = async () => makeConcept({
    title: 'Conductor Baton Silence',
    tagline: 'Music pauses once before the finale',
    coreIdea: 'Orchestra conductor lowers baton at eighty percent tempo, illustrating free usage alert triggers at 80% of monthly quota and no automatic extra charges without user confirmation.',
    visualNotes: 'Subway violinist freezes mid-bow as commuter pocket chimes once on platform.',
    creativeDevice: 'Acoustic freeze-frame interruption instead of visual meter bars.',
    emotionalArc: 'Curiosity turns into confident stillness.',
    targetParadox: 'Stopping briefly preserves uninterrupted momentum.',
    lateralThinkingTechniques: ['denial-1'],
  })
  let evolvedScore
  try {
    const evolvedRun = await metabolizeIdeas([parentSeed], INSIGHT_FIXTURE, ctx, 1)
    evolvedScore = evolvedRun.offspring[0].score
  } finally {
    conceptMapper.mapConcept = originalMapConcept
  }

  assert.ok(evolvedScore > cloneScore, `Expected genuinely evolved offspring (${evolvedScore}) to outscore near-clone (${cloneScore})`)
})

test('TDD denial gate: metabolizeIdeas rejects or skips a verbatim clone instead of emitting it as evolved offspring', async () => {
  const ctx = makeContext({ runId: 'run-denial-clone-gate' })
  const parentSeed = {
    id: 'seed-clone-parent',
    lens: 'Analogy',
    lensId: 'analogy',
    version: 1,
    runId: ctx.runId,
    promptVersion: '1.0.1',
    concept: makeConcept(),
    score: 84,
    rationale: ['Seed'],
    origin: 'seed',
    parentIds: [],
    generation: 0,
  }

  const originalMapConcept = conceptMapper.mapConcept
  conceptMapper.mapConcept = async () => makeConcept() // exact verbatim copy of parent

  try {
    const result = await metabolizeIdeas([parentSeed], INSIGHT_FIXTURE, ctx, 1)
    assert.equal(
      result.offspring.length,
      0,
      'Lineage Denial Protocol must deny/reject a verbatim parent clone rather than promoting it as Gen1 offspring',
    )
    assert.ok(result.events.some(event => event.type === 'skipped'))
  } finally {
    conceptMapper.mapConcept = originalMapConcept
  }
})

test('entropy thermostat: detects near-duplicate offspring, preserves generation/parentIds when diversifying, and retains original if diversification fails', async () => {
  const ctx = makeContext({ runId: 'run-entropy-lineage' })
  const sharedConcept = makeConcept({
    title: 'Shared Platform Watch',
    coreIdea: 'Alpha bravo charlie delta echo foxtrot golf hotel india juliet kilo lima.',
  })
  const pool = [
    {
      id: 'gen0-seed',
      lens: 'Provocation',
      lensId: 'provocation',
      version: 1,
      runId: ctx.runId,
      promptVersion: '1.0.1',
      concept: sharedConcept,
      score: 78,
      rationale: ['Seed'],
      origin: 'seed',
      parentIds: [],
      generation: 0,
    },
    {
      id: 'gen1-clone',
      lens: 'Metabolic Mutation',
      lensId: 'mutation',
      version: 1,
      runId: ctx.runId,
      promptVersion: '1.0.1',
      concept: { ...sharedConcept, title: 'Shared Platform Clock' },
      score: 82,
      rationale: ['Mutation'],
      origin: 'mutation',
      parentIds: ['gen0-seed'],
      generation: 1,
    },
  ]

  const originalMapConcept = conceptMapper.mapConcept
  conceptMapper.mapConcept = async () => makeConcept({
    title: 'Turnstile Origami Ticket',
    tagline: 'Folded paper unfolds only at eighty',
    coreIdea: 'Origami ticket blooms when free usage alert triggers at 80% of monthly quota with no automatic extra charges without user confirmation.',
    visualNotes: 'Commuter hand holds folded copper paper beside platform bench.',
    creativeDevice: 'Tactile paper bloom replacing digital gauges.',
    emotionalArc: 'From tension to playful assurance.',
    targetParadox: 'Physical fragility conveys billing safety.',
    lateralThinkingTechniques: ['entropy-diversification'],
  })

  try {
    const diversified = await regulateCreativeEntropy({
      candidates: pool,
      insight: INSIGHT_FIXTURE,
      context: ctx,
      antiTasteMemory: { lessons: [], prompt: '' },
      threshold: 0.68,
    })
    assert.equal(diversified.report.action, 'diversified')
    const updated = diversified.candidates.find(item => item.id === 'gen1-clone')
    assert.equal(updated.version, 2)
    assert.equal(updated.origin, 'mutation')
    assert.deepEqual(updated.parentIds, ['gen0-seed'])
    assert.equal(updated.generation, 1)

    // If regeneration fails to reduce similarity, original candidate is retained safely
    conceptMapper.mapConcept = async () => ({ ...sharedConcept })
    const failedAttempt = await regulateCreativeEntropy({
      candidates: pool,
      insight: INSIGHT_FIXTURE,
      context: ctx,
      antiTasteMemory: { lessons: [], prompt: '' },
      threshold: 0.68,
    })
    assert.equal(failedAttempt.report.action, 'attempt-failed')
    assert.equal(failedAttempt.candidates.find(item => item.id === 'gen1-clone').version, 1)
  } finally {
    conceptMapper.mapConcept = originalMapConcept
  }
})

// ── 3. Product facts preservation across generations ─────────────────────────

test('product facts: metabolizeIdeas propagates brief product facts into childContext across Gen0 -> Gen1 -> Gen2', async () => {
  const ctx = makeContext({ runId: 'run-fact-propagation' })
  const seenProblems = []
  const originalMapConcept = conceptMapper.mapConcept
  conceptMapper.mapConcept = async (_insightArg, childContext) => {
    seenProblems.push(childContext.problem)
    return makeConcept({ title: `Gen-${seenProblems.length}` })
  }

  try {
    const gen0 = [
      {
        id: 'seed-facts-0',
        lens: 'Constraint Reversal',
        lensId: 'constraint-reversal',
        version: 1,
        runId: ctx.runId,
        promptVersion: '1.0.1',
        concept: makeConcept(),
        score: 80,
        rationale: ['Seed'],
        origin: 'seed',
        parentIds: [],
        generation: 0,
      },
    ]
    const gen1 = await metabolizeIdeas(gen0, INSIGHT_FIXTURE, ctx, 1)
    await metabolizeIdeas(gen1.offspring, INSIGHT_FIXTURE, ctx, 1)

    assert.equal(seenProblems.length, 2)
    for (const problemText of seenProblems) {
      assert.match(problemText, /Free usage alert triggers at 80% of monthly quota/)
      assert.match(problemText, /No automatic extra charges without user confirmation/)
      assert.match(problemText, /Single subway station platform and two actors/)
    }
  } finally {
    conceptMapper.mapConcept = originalMapConcept
  }
})

test('TDD product-fact preservation gate: pipeline rejects or refuses to advance a Gen1/Gen2 concept that drops mandatory PRODUCT FACT / MUST PRESERVE constraints', async () => {
  const factDroppingCandidate = {
    id: 'gen1-dropped-fact',
    lens: 'Metabolic Mutation',
    lensId: 'mutation',
    version: 1,
    runId: 'run-fact-gate',
    promptVersion: '1.0.1',
    concept: makeConcept({
      title: 'Unlimited Magic',
      tagline: 'Never worry again',
      coreIdea: 'Enjoy endless freedom without ever hearing about limits or billing.',
      visualNotes: 'Two actors smiling in a cafe.',
      creativeDevice: 'Vanishing limit bar',
      emotionalArc: 'Pure excitement',
      targetParadox: 'Freedom with zero boundaries',
    }),
    score: 95,
    rationale: ['High heuristic novelty because it dropped brief constraints'],
    origin: 'mutation',
    parentIds: ['seed-fact-valid'],
    generation: 1,
  }
  const factPreservingCandidate = {
    id: 'seed-fact-valid',
    lens: 'Constraint Reversal',
    lensId: 'constraint-reversal',
    version: 1,
    runId: 'run-fact-gate',
    promptVersion: '1.0.1',
    concept: makeConcept({ title: 'Honest 80% Beacon' }),
    score: 82,
    rationale: ['Preserves stated facts'],
    origin: 'seed',
    parentIds: [],
    generation: 0,
  }

  const result = await runAgentWithDependencies(
    { goal: 'Launch trustworthy commuter alert', brief: BASE_BRIEF, language: 'en' },
    {
      skipConfigurationCheck: true,
      runtime: { mode: 'Groq', provider: { generateCreativeText: async () => ({ text: '{}' }) }, providerConfig: null },
      createExecutionPlan: async () => makePlan(),
      generateInsight: async () => INSIGHT_FIXTURE,
      discoverConcepts: async () => ({ candidates: [factPreservingCandidate], selected: factPreservingCandidate, strategy: 'five-technique-v1', failedLenses: [] }),
      metabolizeIdeas: async seeds => ({ candidates: [...seeds, factDroppingCandidate], offspring: [factDroppingCandidate], events: [{ type: 'mutation', message: 'Mutated', parentIds: ['seed-fact-valid'] }] }),
      regulateCreativeEntropy: async ({ candidates }) => ({ candidates, report: { diversityScore: 80, maxSimilarity: 0.2, threshold: 0.68, action: 'not-needed', candidateCount: candidates.length, antiTasteLessonIds: [], notes: [] } }),
      // Simulate Court erroneously trying to advance the fact-dropping candidate
      judgeConceptCandidates: async ({ candidates }) => ({
        source: 'model',
        selectedCandidateId: 'gen1-dropped-fact',
        summary: 'Erroneous selection of fact-dropping concept',
        rubric: ['Fit'],
        reviews: candidates.map(item => ({
          candidateId: item.id,
          score: item.id === 'gen1-dropped-fact' ? 92 : 80,
          verdict: 'advance',
          rationale: ['Fixture'],
          strengths: ['Fixture'],
          weaknesses: ['Fixture'],
          nextActions: ['Fixture'],
        })),
      }),
      writeScript: async selected => makeScript(selected.title),
      reviewCreativeScript: async () => makeScriptReview(86, 'ready'),
    },
  )

  assert.equal(result.sourceBrief, BASE_BRIEF)
  assert.notEqual(
    result.creativeIR.discovery.selectedCandidateId,
    'gen1-dropped-fact',
    'Pipeline must not finalize a candidate that omits mandatory PRODUCT FACT / MUST PRESERVE constraints',
  )
})

// ── 4. Preventing false denial / false rejection ─────────────────────────────

test('prevent false denial: entropy thermostat does not falsely regenerate distinct Gen0/Gen1/Gen2 concepts that share mandatory product facts', async () => {
  const ctx = makeContext({ runId: 'run-no-false-denial' })
  const sharedFactPhrase = 'Free usage alert triggers at 80% of monthly quota with no automatic extra charges without user confirmation'
  const gen0 = {
    id: 'seed-0',
    lens: 'Provocation',
    lensId: 'provocation',
    version: 1,
    runId: ctx.runId,
    promptVersion: '1.0.1',
    concept: makeConcept({
      title: 'Subway Clock Pause',
      tagline: 'One calm pause',
      coreIdea: `${sharedFactPhrase} shown by a mechanical station clock.`,
      visualNotes: 'Rusty iron clock gears halt briefly beside commuter bench.',
      creativeDevice: 'Mechanical pendulum arrest on platform.',
      emotionalArc: 'Restlessness settles into certainty.',
      targetParadox: 'Stopping time protects motion.',
      lateralThinkingTechniques: ['provocation'],
    }),
    score: 80,
    rationale: ['Gen0'],
    origin: 'seed',
    parentIds: [],
    generation: 0,
  }
  const gen1 = {
    id: 'mut-1',
    lens: 'Metabolic Mutation',
    lensId: 'mutation',
    version: 1,
    runId: ctx.runId,
    promptVersion: '1.0.1',
    concept: makeConcept({
      title: 'Thermos Steam Whistle',
      tagline: 'Warm warning before empty',
      coreIdea: `${sharedFactPhrase} expressed as a soft kettle steam note.`,
      visualNotes: 'Winter scarf, brass thermos lid lifting gently on wooden kiosk counter.',
      creativeDevice: 'Acoustic warmth metaphor for threshold awareness.',
      emotionalArc: 'Chill impatience melts into cozy reassurance.',
      targetParadox: 'A gentle whistle creates quiet peace.',
      lateralThinkingTechniques: ['mutation'],
    }),
    score: 83,
    rationale: ['Gen1'],
    origin: 'mutation',
    parentIds: ['seed-0'],
    generation: 1,
  }
  const gen2 = {
    id: 'mut-2',
    lens: 'Metabolic Mutation',
    lensId: 'mutation',
    version: 1,
    runId: ctx.runId,
    promptVersion: '1.0.1',
    concept: makeConcept({
      title: 'Turnstile Shadow Line',
      tagline: 'Cross only when you choose',
      coreIdea: `${sharedFactPhrase} visualized through chalk shadow markings on concrete steps.`,
      visualNotes: 'Morning sunlight casts diagonal chalk stripe across concrete stairs.',
      creativeDevice: 'Architectural sunlight boundary marker.',
      emotionalArc: 'Doubt sharpens into deliberate agency.',
      targetParadox: 'Clear boundary unlocks confident crossing.',
      lateralThinkingTechniques: ['constraint-reversal'],
    }),
    score: 86,
    rationale: ['Gen2'],
    origin: 'mutation',
    parentIds: ['mut-1'],
    generation: 2,
  }

  const originalMapConcept = conceptMapper.mapConcept
  let regenerationCalls = 0
  conceptMapper.mapConcept = async () => {
    regenerationCalls++
    return makeConcept()
  }

  try {
    const entropy = await regulateCreativeEntropy({
      candidates: [gen0, gen1, gen2],
      insight: INSIGHT_FIXTURE,
      context: ctx,
      antiTasteMemory: { lessons: [], prompt: '' },
      threshold: 0.68,
    })
    assert.equal(entropy.report.action, 'not-needed')
    assert.equal(regenerationCalls, 0, 'Must not falsely regenerate genuinely diverse candidates sharing product facts')
    assert.ok(entropy.report.maxSimilarity < 0.68)
    assert.deepEqual(entropy.candidates.map(c => c.version), [1, 1, 1])
  } finally {
    conceptMapper.mapConcept = originalMapConcept
  }
})

test('prevent false denial: Creative Court judges Gen0/Gen1/Gen2 blindly without lineage bias and allows valid Gen2 candidate to win', async () => {
  const gen0 = {
    id: 'cand-gen0',
    lens: 'Provocation',
    lensId: 'provocation',
    version: 1,
    runId: 'run-court-blind',
    promptVersion: '1.0.1',
    concept: makeConcept({ title: 'Baseline Gen0 Idea' }),
    score: 88,
    rationale: ['High initial heuristic score'],
    origin: 'seed',
    parentIds: [],
    generation: 0,
  }
  const gen2 = {
    id: 'cand-gen2',
    lens: 'Metabolic Mutation',
    lensId: 'mutation',
    version: 1,
    runId: 'run-court-blind',
    promptVersion: '1.0.1',
    concept: makeConcept({ title: 'Evolved Gen2 Winner' }),
    score: 79,
    rationale: ['Gen2 child'],
    origin: 'mutation',
    parentIds: ['cand-gen1'],
    generation: 2,
  }

  let capturedPrompt = ''
  const courtDecision = await judgeConceptCandidates({
    goal: 'Create commuter trust film',
    brief: BASE_BRIEF,
    insight: INSIGHT_FIXTURE.mainInsight,
    candidates: [gen0, gen2],
    context: {
      ...makeContext({ runId: 'run-court-blind' }),
      provider: {
        generateCreativeText: async prompt => {
          capturedPrompt = prompt
          return {
            text: JSON.stringify({
              selectedCandidateId: 'cand-gen2',
              summary: 'Gen2 candidate best reconciles facts with fresh mechanism.',
              reviews: [
                {
                  candidateId: 'cand-gen0',
                  criterionScores: {
                    briefGoalFit: 80,
                    insightDepth: 75,
                    originality: 70,
                    emotionalStrategicCoherence: 75,
                    executionClarity: 80,
                    riskEthicalAwareness: 85,
                  },
                  verdict: 'revise',
                  rationale: ['Predictable baseline framing.'],
                  strengths: ['Clear facts'],
                  weaknesses: ['Conventional metaphor'],
                  nextActions: ['Sharpen mechanism'],
                },
                {
                  candidateId: 'cand-gen2',
                  criterionScores: {
                    briefGoalFit: 92,
                    insightDepth: 90,
                    originality: 94,
                    emotionalStrategicCoherence: 90,
                    executionClarity: 88,
                    riskEthicalAwareness: 95,
                  },
                  verdict: 'advance',
                  rationale: ['Strongest originality while preserving product facts.'],
                  strengths: ['Original and fact-accurate'],
                  weaknesses: ['Minor pacing polish'],
                  nextActions: ['Proceed to script'],
                },
              ],
            }),
          }
        },
      },
      providerConfig: null,
    },
  })

  assert.doesNotMatch(capturedPrompt, /"generation"|"parentIds"|"origin"/)
  assert.equal(courtDecision.selectedCandidateId, 'cand-gen2')
  assert.equal(courtDecision.reviews.find(r => r.candidateId === 'cand-gen2').verdict, 'advance')
})

test('prevent false denial: failed metabolism preserves seeds and idea-level court rejection never falsely fails the run', async () => {
  const ctx = makeContext({ runId: 'run-isolation' })
  const seeds = [
    {
      id: 'seed-safe-1',
      lens: 'Provocation',
      lensId: 'provocation',
      version: 1,
      runId: ctx.runId,
      promptVersion: '1.0.1',
      concept: makeConcept({ title: 'Safe Seed One' }),
      score: 85,
      rationale: ['Seed 1'],
      origin: 'seed',
      parentIds: [],
      generation: 0,
    },
    {
      id: 'seed-safe-2',
      lens: 'Analogy',
      lensId: 'analogy',
      version: 1,
      runId: ctx.runId,
      promptVersion: '1.0.1',
      concept: makeConcept({ title: 'Safe Seed Two' }),
      score: 79,
      rationale: ['Seed 2'],
      origin: 'seed',
      parentIds: [],
      generation: 0,
    },
  ]

  const originalMapConcept = conceptMapper.mapConcept
  conceptMapper.mapConcept = async () => {
    throw new Error('Transient metabolism failure')
  }
  let metabolism
  try {
    metabolism = await metabolizeIdeas(seeds, INSIGHT_FIXTURE, ctx, 2)
  } finally {
    conceptMapper.mapConcept = originalMapConcept
  }
  assert.equal(metabolism.offspring.length, 0)
  assert.equal(metabolism.candidates.length, 2)
  assert.ok(metabolism.events.every(event => event.type === 'skipped'))

  const run = await runAgentWithDependencies(
    { goal: 'Keep valid seeds alive', brief: BASE_BRIEF, language: 'en' },
    {
      skipConfigurationCheck: true,
      runtime: { mode: 'Groq', provider: { generateCreativeText: async () => ({ text: '{}' }) }, providerConfig: null },
      createExecutionPlan: async () => makePlan(),
      generateInsight: async () => INSIGHT_FIXTURE,
      discoverConcepts: async () => ({ candidates: seeds, selected: seeds[0], strategy: 'five-technique-v1', failedLenses: [] }),
      metabolizeIdeas: async incoming => ({ candidates: incoming, offspring: [], events: metabolism.events }),
      regulateCreativeEntropy: async ({ candidates }) => ({
        candidates,
        report: { diversityScore: 76, maxSimilarity: 0.3, threshold: 0.68, action: 'not-needed', candidateCount: candidates.length, antiTasteLessonIds: [], notes: [] },
      }),
      judgeConceptCandidates: async () => ({
        source: 'model',
        selectedCandidateId: 'seed-safe-1',
        summary: 'Seed 1 advances; Seed 2 rejected.',
        rubric: ['Fit'],
        reviews: [
          { candidateId: 'seed-safe-1', score: 88, verdict: 'advance', rationale: ['Valid'], strengths: ['Clear'], weaknesses: ['Minor'], nextActions: ['Script'] },
          { candidateId: 'seed-safe-2', score: 42, verdict: 'reject', rationale: ['Weak'], strengths: ['None'], weaknesses: ['Off-brief'], nextActions: ['Drop'] },
        ],
      }),
      writeScript: async selected => makeScript(selected.title),
      reviewCreativeScript: async () => makeScriptReview(86, 'ready'),
    },
  )

  assert.equal(run.status, 'done')
  assert.equal(run.creativeIR.discovery.selectedCandidateId, 'seed-safe-1')
  assert.ok(run.creativeIR.court.reviews.some(r => r.candidateId === 'seed-safe-2' && r.verdict === 'reject'))
})

test('cleanup temporary test state', () => {
  fs.rmSync(tempRoot, { recursive: true, force: true })
  assert.equal(fs.existsSync(tempRoot), false)
})
