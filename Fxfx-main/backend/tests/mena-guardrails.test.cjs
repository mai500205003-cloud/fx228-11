'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const guardrailModule = require('../dist/modules/mena-guardrails.js')
const { mapConcept } = require('../dist/modules/concept-mapper.js')
const { discoverConcepts } = require('../dist/modules/discovery-engine.js')
const { judgeConceptCandidates } = require('../dist/modules/creative-court.js')

test('MENA guardrails and Egyptian style pack load valid data files', () => {
  const guardrailsPath = path.resolve(__dirname, '../data/mena-guardrails.json')
  const stylePackPath = path.resolve(__dirname, '../data/egyptian-style-pack.json')
  const presetsPath = path.resolve(__dirname, '../data/court-discovery-presets.json')
  const guardrailsFile = JSON.parse(fs.readFileSync(guardrailsPath, 'utf8'))
  const stylePackFile = JSON.parse(fs.readFileSync(stylePackPath, 'utf8'))
  const presetsFile = JSON.parse(fs.readFileSync(presetsPath, 'utf8'))

  assert.deepEqual(guardrailModule.loadMenaGuardrails(guardrailsPath), guardrailsFile)
  assert.deepEqual(guardrailModule.loadEgyptianStylePack(stylePackPath), stylePackFile)
  assert.deepEqual(guardrailModule.loadCourtDiscoveryPresets(presetsPath), presetsFile)
  assert.ok(guardrailsFile.banned_translated_cliches.length)
  assert.equal(guardrailsFile.ad_policy_red_flags.length, 20)
  assert.equal(guardrailsFile.egyptian_hooks.length, 30)
  assert.ok(stylePackFile.anti_ai_copywriting.principles.length)
  assert.ok(stylePackFile.anti_ai_copywriting.practical_workflow.length)
  assert.ok(stylePackFile.anti_ai_copywriting.rewrite_examples.length)
  assert.ok(stylePackFile.egyptian_humor_satire.devices.length)
  assert.ok(stylePackFile.egyptian_humor_satire.brand_safety.length)
  assert.deepEqual(presetsFile.discovery_presets.map(preset => preset.id), [
    'agility_story',
    'create_idea_compass',
    'extract_business_ideas',
  ])
  assert.deepEqual(presetsFile.court_presets.map(preset => preset.id), [
    'critic_v1',
    'analyze_claims',
    'review_design',
  ])
})

test('translated clichés are detected and replaced with Egyptian alternatives', () => {
  const cliché = 'عالمي المستوى'
  assert.deepEqual(
    guardrailModule.findBannedTranslatedCliches(`منتج عالمي   المستوى للاستخدام`),
    [cliché],
  )
  assert.equal(
    guardrailModule.replaceBannedTranslatedCliches(`منتج ${cliché}`),
    'منتج على قد الإيد',
  )
})

test('generation, court, and style prompt formatters expose their corresponding data', async () => {
  const guardrails = guardrailModule.menaGuardrails
  const stylePack = guardrailModule.egyptianStylePack
  const providerCalls = []
  const provider = {
    generateCreativeText: async (prompt) => {
      providerCalls.push(prompt)
      if (prompt.includes('Transform this strategic insight')) {
        return {
          text: JSON.stringify({
            title: 'عالمي المستوى',
            tagline: 'فكرة بسيطة',
            coreIdea: 'حل عملي وواضح',
            visualNotes: 'مشهد يومي',
            creativeDevice: 'مفارقة خفيفة',
            emotionalArc: 'من التوتر للراحة',
            targetParadox: 'راحة من غير تعقيد',
            lateralThinkingTechniques: ['تشبيه'],
          }),
        }
      }
      return {
        text: JSON.stringify({
          selectedCandidateId: 'candidate-1',
          summary: 'A clear concept.',
          reviews: [{
            candidateId: 'candidate-1',
            criterionScores: {
              briefGoalFit: 80,
              insightDepth: 80,
              originality: 80,
              emotionalStrategicCoherence: 80,
              executionClarity: 80,
              riskEthicalAwareness: 80,
            },
            verdict: 'advance',
            rationale: ['Clear and relevant.'],
            strengths: ['Specific.'],
            weaknesses: ['None noted.'],
            nextActions: ['Proceed.'],
          }],
        }),
      }
    },
  }

  const stylePrompt = guardrailModule.formatEgyptianStylePrompt()
  assert.match(stylePrompt, new RegExp(stylePack.anti_ai_copywriting.principles[0]))
  assert.match(stylePrompt, new RegExp(stylePack.egyptian_humor_satire.devices[0].name))
  assert.match(stylePrompt, /Practical writing workflow/)
  assert.match(stylePrompt, /Rewrite examples/)
  assert.match(stylePrompt, /Brand-safety boundaries/)
  assert.match(guardrailModule.formatEgyptianCourtStylePrompt(), /brand-damaging material/)
  assert.ok(guardrailModule.formatMenaGenerationGuardrails().includes(guardrails.egyptian_hooks[0].template))
  assert.match(guardrailModule.formatMenaCourtGuardrails(), new RegExp(guardrails.ad_policy_red_flags[0]))
  assert.ok(guardrailModule.formatDiscoveryPresets().includes('create_idea_compass'))
  assert.ok(guardrailModule.formatCourtPresets().includes('critic_v1'))
  assert.equal(guardrailModule.formatDiscoveryPresets([]), '')
  assert.equal(guardrailModule.formatCourtPresets([]), '')

  const generated = await mapConcept({ mainInsight: 'فكرة إبداعية' }, {
    domain: 'إعلان',
    problem: 'مشكلة يومية',
    target: 'جمهور مصري',
    language: 'ar',
    provider,
  })
  assert.equal(generated.title, 'على قد الإيد')
  assert.match(providerCalls[0], /Egyptian ad-writing and humor style guide/)
  assert.match(providerCalls[0], /Regional advertising guardrails/)
  assert.match(providerCalls[0], /FX2 discovery presets/)
  assert.match(providerCalls[0], /Practical writing workflow/)
  assert.ok(providerCalls[0].includes(guardrails.egyptian_hooks[0].template))
  assert.ok(providerCalls[0].includes(guardrails.ad_policy_red_flags[0]))

  let discoveryContext
  const discovery = await discoverConcepts({
    mainInsight: 'An insight for a local campaign.',
    lateralThinkingBreakdown: {
      provocation: { provocation: 'Reverse the expected.' },
    },
  }, {
    domain: 'Advertising',
    problem: 'Create a local campaign.',
    target: 'Egyptian audience',
    language: 'en',
  }, 1, async (_insight, context) => {
    discoveryContext = context
    return {
      title: 'عالمي المستوى',
      tagline: 'A clear idea',
      coreIdea: 'A practical concept',
      visualNotes: 'One scene',
      creativeDevice: 'A simple reveal',
      emotionalArc: 'Concern to calm',
      targetParadox: 'Freedom with clarity',
      lateralThinkingTechniques: ['provocation'],
    }
  })
  assert.equal(discovery.candidates[0].concept.title, 'على قد الإيد')
  assert.match(discoveryContext.problem, /Egyptian audience guidance/)
  assert.match(discoveryContext.problem, /FX2 discovery presets/)
  assert.ok(discoveryContext.problem.includes('create_idea_compass'))
  assert.ok(discoveryContext.problem.includes(guardrails.egyptian_hooks[0].template))
  assert.ok(discoveryContext.problem.includes(guardrails.ad_policy_red_flags[0]))

  const candidate = {
    id: 'candidate-1',
    lens: 'Fixture',
    concept: {
      title: 'Clear idea',
      tagline: 'Simple line',
      coreIdea: 'A useful concept.',
      visualNotes: 'One scene.',
      creativeDevice: 'A simple reveal.',
      emotionalArc: 'Concern to calm.',
      targetParadox: 'Freedom with clarity.',
    },
    score: 80,
    rationale: ['Fixture.'],
  }
  await judgeConceptCandidates({
    goal: 'Create a clear campaign',
    brief: 'Audience wants a useful product.',
    insight: 'People value clarity.',
    candidates: [candidate],
    context: {
      domain: 'Advertising',
      problem: 'Create a campaign.',
      target: 'General audience',
      language: 'en',
      provider,
    },
  })
  assert.match(providerCalls[1], /Regional advertising risk checklist/)
  assert.match(providerCalls[1], /FX2 court presets/)
  assert.match(providerCalls[1], /Egyptian style and brand-safety review/)
  assert.match(providerCalls[1], /لا تستخدم ألفاظًا سوقية أو إيحاءات أو سخرية جارحة/)
  assert.ok(providerCalls[1].includes(guardrails.ad_policy_red_flags[0]))
})

test('missing or malformed guardrail files safely return empty data', () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'textfx-guardrail-fallback-'))
  const originalWarn = console.warn
  console.warn = () => {}

  try {
    const emptyGuardrails = {
      banned_translated_cliches: [],
      ad_policy_red_flags: [],
      egyptian_hooks: [],
    }
    const emptyStylePack = {
      anti_ai_copywriting: { principles: [], avoid: [], quality_checks: [] },
      egyptian_humor_satire: { principles: [], devices: [], boundaries: [] },
    }
    const compatibleLegacyStylePack = {
      anti_ai_copywriting: { principles: ['principle'], avoid: ['avoid'], quality_checks: ['check'] },
      egyptian_humor_satire: {
        principles: ['humor'],
        devices: [{ name: 'device', guidance: 'guide', example: 'example' }],
        boundaries: ['boundary'],
      },
    }
    const emptyPresets = { discovery_presets: [], court_presets: [] }
    const missingGuardrails = path.join(tempRoot, 'missing-guardrails.json')
    const missingStylePack = path.join(tempRoot, 'missing-style-pack.json')
    const legacyStylePackPath = path.join(tempRoot, 'legacy-style-pack.json')
    const missingPresets = path.join(tempRoot, 'missing-presets.json')
    const malformedGuardrails = path.join(tempRoot, 'malformed-guardrails.json')
    const malformedStylePack = path.join(tempRoot, 'malformed-style-pack.json')
    const malformedPresets = path.join(tempRoot, 'malformed-presets.json')

    fs.writeFileSync(malformedGuardrails, '{invalid json')
    fs.writeFileSync(malformedStylePack, '{invalid json')
    fs.writeFileSync(malformedPresets, '{invalid json')
    fs.writeFileSync(legacyStylePackPath, JSON.stringify(compatibleLegacyStylePack))

    assert.deepEqual(guardrailModule.loadMenaGuardrails(missingGuardrails), emptyGuardrails)
    assert.deepEqual(guardrailModule.loadMenaGuardrails(malformedGuardrails), emptyGuardrails)
    assert.deepEqual(guardrailModule.loadEgyptianStylePack(missingStylePack), emptyStylePack)
    assert.deepEqual(guardrailModule.loadEgyptianStylePack(malformedStylePack), emptyStylePack)
    assert.deepEqual(guardrailModule.loadEgyptianStylePack(legacyStylePackPath), compatibleLegacyStylePack)
    assert.deepEqual(guardrailModule.loadCourtDiscoveryPresets(missingPresets), emptyPresets)
    assert.deepEqual(guardrailModule.loadCourtDiscoveryPresets(malformedPresets), emptyPresets)
  } finally {
    console.warn = originalWarn
    fs.rmSync(tempRoot, { recursive: true, force: true })
  }
})
