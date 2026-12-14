'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')

const { synthesizeLateralThinking } = require('../dist/modules/lateral-thinking-agent.js')
const { createCanonicalContext } = require('../dist/modules/canonical-context.js')

function createProvider(visualResponse, analogyResponse = null, unsafeContent = false, omitProvocationInsight = false) {
  return {
    generateCreativeText: async (prompt, _system, config) => {
      if (prompt.includes('Write only an English Midjourney visual prompt')) {
        return visualResponse(prompt, config)
      }
      if (prompt.includes('Create visual aesthetics')) {
        return visualResponse(prompt, config)
      }
      if (prompt.includes('Repair the malformed analogy output')) {
        return { text: JSON.stringify({ analogies: [{
          sourceField: 'Wayfinding',
          sharedPrinciple: 'Clear cues reduce hesitation',
          application: 'Make the stated choice easier to navigate.',
          metaphor: 'A clear signpost among many choices',
        }] }) }
      }
      if (prompt.includes('Create a concise debate')) {
        return { text: JSON.stringify({
          voices: [
            { agent: 'Creative Rebel', stance: 'Reframe', sharpCritique: 'Avoid generic care', contribution: 'Unexpected welcome' },
            { agent: 'Strategy Master', stance: 'Protect fit', sharpCritique: 'Ground in RTB', contribution: 'Lavender trust', trendAngle: '', liveEventCite: '' },
            { agent: 'Picky Client', stance: 'Demand clarity', sharpCritique: 'Keep it ownable', contribution: 'One umbrella idea' },
          ],
          conflictPoint: 'Emotion versus proof',
          resolution: 'Use welcome as the emotional bridge',
          debateSummary: 'A unified hospitality platform',
          trendConnection: 'Home welcome',
          liveEventUsed: '',
          finalMasterpiece: {
            headline: 'The Welcome That Lingers',
            tagline: 'Clean homes, lasting welcome',
            coreIdea: 'DAC turns daily floor care into an enduring welcome',
            emotionalTruth: 'Care makes a home ready',
            creativeDevice: 'A welcoming floor becomes an emotional stage',
            visualNotes: 'A family gathering arriving at a lavender-clean home',
          },
        }) }
      }
      if (prompt.includes('Synthesize these five lateral-thinking outputs')) {
        return { text: JSON.stringify({
          synthesizedInsight: 'Homes are prepared through care.',
          creativeBreakthrough: 'Turn floor care into an experience of welcome.',
        }) }
      }
      if (prompt.includes('Use provocation')) {
        return { text: JSON.stringify({
          provocation: 'Reversal',
          reversal: 'Cleanliness is welcome',
          opportunity: 'Ownership',
          ...(omitProvocationInsight ? {} : { creativeInsight: unsafeContent ? 'Add a QR code and a guaranteed 20% discount.' : 'The floor introduces the home' }),
        }) }
      }
      if (prompt.includes('cross-domain analogies')) {
        return analogyResponse || { text: JSON.stringify({ analogies: [{ sourceField: 'Hospitality', sharedPrinciple: 'Preparation expresses care', application: 'Apply to floor care', metaphor: 'The floor is the welcome' }] }) }
      }
      if (prompt.includes('unexpected random stimulus')) {
        return { text: JSON.stringify({ randomWord: 'Doorway', forcedConnection: 'Entry creates readiness', visualMetaphor: 'A threshold', unexpectedAngle: 'Welcome begins before arrival' }) }
      }
      if (prompt.includes('positive and negative extremes')) {
        return { text: JSON.stringify({ extremePositive: 'Perfectly clean', extremeNegative: 'Neglected', desirableMiddle: 'Ready without anxiety', paradox: 'Utility can feel emotional' }) }
      }
      if (prompt.includes('Turn the constraint itself')) {
        return { text: JSON.stringify({ constraint: 'Daily cleaning', reversal: 'Make care ceremonial', opportunity: 'Lavender becomes a welcome ritual', insight: 'Routine can create pride' }) }
      }
      throw new Error(`Unexpected fixture prompt: ${prompt.slice(0, 80)}`)
    },
  }
}

test('visual provider failure rejects instead of returning a synthetic prompt', async () => {
  const provider = createProvider(() => {
    const err = new Error('Groq request failed (HTTP 503).')
    err.status = 503
    throw err
  })

  await assert.rejects(synthesizeLateralThinking({
    domain: 'innovation',
    problem: 'Unify DAC cleaning and lasting fragrance.',
    target: 'KSA and UAE audiences',
    language: 'en',
    provider,
    providerConfig: { runId: 'visual-provider-failure', runBudgetUsd: 8, callBudgetUsd: 1.5, providerId: 'groq', model: 'openai/gpt-oss-120b', task: 'candidate-generation' },
  }), /Groq request failed \(HTTP 503\)/)
})

test('malformed provider analogy is rejected without a repair attempt', async () => {
  const provider = createProvider(
    () => ({ text: JSON.stringify({
      midjourneyPrompt: 'A grounded campaign image with natural light and an authentic moment.',
      negativePrompt: 'unsupported claims',
      styleKeywords: ['cinematic', 'natural light', 'authentic'],
      colorPalette: ['#F5F1E8', '#53635A', '#C49A6C'],
      mood: 'Grounded',
      aspectRatio: '16:9',
      version: 'test',
      trendInfluence: 'None',
    }) }),
    { text: JSON.stringify({ analogies: [{ sourceField: 'Wayfinding', metaphor: 'A clear signpost' }] }) },
  )

  await assert.rejects(synthesizeLateralThinking({
    domain: 'community services',
    problem: 'Help residents understand how to volunteer for a scheduled community shift.',
    target: 'Local residents',
    language: 'en',
    provider,
    providerConfig: { runId: 'analogy-schema-recovery', runBudgetUsd: 8, callBudgetUsd: 1.5, providerId: 'groq', model: 'openai/gpt-oss-120b', task: 'candidate-generation' },
  }), /Analogy generation: provider returned an incomplete or invalid analogy/)
})

test('lateral field completion retains the canonical brief and grounding constraints', async () => {
  const completionPrompts = []
  const baseProvider = createProvider(
    () => ({ text: JSON.stringify({
      midjourneyPrompt: 'A grounded campaign image with natural light and an authentic moment.',
      negativePrompt: 'unsupported claims',
      styleKeywords: ['cinematic', 'natural light', 'authentic'],
      colorPalette: ['#F5F1E8', '#53635A', '#C49A6C'],
      mood: 'Grounded',
      aspectRatio: '16:9',
      version: 'test',
      trendInfluence: 'None',
    }) }),
    null,
    false,
    true,
  )
  const provider = {
    generateCreativeText: async (prompt, system, config) => {
      if (prompt.includes('Complete only these missing JSON fields')) {
        completionPrompts.push(prompt)
        return { text: JSON.stringify({ creativeInsight: 'The floor introduces the home.' }) }
      }
      return baseProvider.generateCreativeText(prompt, system, config)
    },
  }
  const brief = `Brand: DAC floor cleaner.
Challenge: Unify daily floor cleaning and lasting fragrance.
Audience: Residents preparing a home for guests.
Constraints: Do not invent QR codes, apps, discounts, or service guarantees.`

  await assert.rejects(synthesizeLateralThinking({
    domain: 'home cleaning',
    problem: brief,
    target: 'Residents preparing a home for guests',
    canonicalContext: createCanonicalContext(brief),
    language: 'en',
    provider,
    providerConfig: { runId: 'grounded-field-completion', runBudgetUsd: 8, callBudgetUsd: 1.5, providerId: 'groq', model: 'openai/gpt-oss-120b', task: 'candidate-generation' },
  }), /Provocation: provider omitted required field "creativeInsight"/)

  assert.equal(completionPrompts.length, 0)
})

test('Insight rejects unbriefed technology, offers, and claims instead of returning a fallback', async () => {
  const provider = createProvider(
    () => ({ text: JSON.stringify({
      midjourneyPrompt: 'A grounded campaign image with natural light and an authentic moment.',
      negativePrompt: 'unsupported claims',
      styleKeywords: ['cinematic', 'natural light', 'authentic'],
      colorPalette: ['#F5F1E8', '#53635A', '#C49A6C'],
      mood: 'Grounded',
      aspectRatio: '16:9',
      version: 'test',
      trendInfluence: 'None',
    }) }),
    null,
    true,
  )
  const brief = `Client: City transit agency.
Challenge: Occasional riders overlook transit for everyday journeys.
Audience: Residents planning ordinary weekday trips.
Constraints: Do not invent QR codes, apps, discounts, or service guarantees.`
  await assert.rejects(synthesizeLateralThinking({
    domain: 'public transit',
    problem: brief,
    target: 'Residents planning ordinary weekday trips',
    language: 'en',
    provider,
    providerConfig: { runId: 'insight-grounding-recovery', runBudgetUsd: 8, callBudgetUsd: 1.5, providerId: 'groq', model: 'openai/gpt-oss-120b', task: 'candidate-generation' },
  }), /Insight generation: provider output violated strategic grounding:/)
})

test('missing midjourneyPrompt is completed without failing lateral insight generation', async () => {
  const provider = createProvider((prompt) => {
    if (prompt.includes('Write only an English Midjourney visual prompt')) {
      return { text: JSON.stringify({
        midjourneyPrompt: 'Cinematic view of a welcoming home, guided by the supplied campaign notes.',
      }) }
    }
    return { text: JSON.stringify({
      negativePrompt: 'text overlays',
      styleKeywords: ['cinematic', 'natural light', 'authentic'],
      colorPalette: ['#F5F1E8', '#53635A', '#C49A6C'],
      mood: 'Warm and grounded',
      aspectRatio: '16:9',
      version: 'test',
      trendInfluence: 'None',
    }) }
  })

  const output = await synthesizeLateralThinking({
    domain: 'innovation',
    problem: 'Unify DAC cleaning and lasting fragrance.',
    target: 'KSA and UAE audiences',
    language: 'en',
    provider,
    providerConfig: { runId: 'visual-missing-field', runBudgetUsd: 8, callBudgetUsd: 1.5, providerId: 'groq', model: 'openai/gpt-oss-120b', task: 'candidate-generation' },
  })

  assert.equal(output.visualPromptStatus, 'completion')
  assert.match(output.visualPrompt.midjourneyPrompt, /welcoming home/)
  assert.ok(output.creativeBreakthrough)
})
