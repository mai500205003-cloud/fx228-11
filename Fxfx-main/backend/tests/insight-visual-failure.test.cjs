'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')

const { synthesizeLateralThinking } = require('../dist/modules/lateral-thinking-agent.js')

test('visual provider failure rejects instead of returning a synthetic prompt', async () => {
  const provider = {
    generateCreativeText: async (prompt, _system, config) => {
      if (prompt.includes('Create visual aesthetics')) {
        const err = new Error('Groq request failed (HTTP 503).')
        err.status = 503
        throw err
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
        return { text: JSON.stringify({ provocation: 'Reversal', reversal: 'Cleanliness is welcome', opportunity: 'Ownership', creativeInsight: 'The floor introduces the home' }) }
      }
      if (prompt.includes('cross-domain analogies')) {
        return { text: JSON.stringify({ analogies: [{ sourceField: 'Hospitality', sharedPrinciple: 'Preparation expresses care', application: 'Apply to floor care', metaphor: 'The floor is the welcome' }] }) }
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

  await assert.rejects(synthesizeLateralThinking({
    domain: 'innovation',
    problem: 'Unify DAC cleaning and lasting fragrance.',
    target: 'KSA and UAE audiences',
    language: 'en',
    provider,
    providerConfig: { runId: 'visual-provider-failure', runBudgetUsd: 8, callBudgetUsd: 1.5, providerId: 'groq', model: 'llama-3.3-70b-versatile', task: 'candidate-generation' },
  }), /Groq request failed \(HTTP 503\)/)
})
