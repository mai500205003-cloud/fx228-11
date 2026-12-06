'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const { judgeConceptCandidates } = require('../dist/modules/creative-court.js')

test('Creative Court uses bounded critic_v1 calibration without changing its response schema', async () => {
  let courtPrompt = ''
  const candidates = [
    { id: 'candidate-pass', lens: 'Fixture', concept: { title: 'Pass concept' }, score: 90, rationale: [] },
    { id: 'candidate-revise', lens: 'Fixture', concept: { title: 'Revise concept' }, score: 80, rationale: [] },
  ]
  const criterionScores = (score) => ({
    briefGoalFit: score,
    insightDepth: score,
    originality: score,
    emotionalStrategicCoherence: score,
    executionClarity: score,
    riskEthicalAwareness: score,
  })
  const provider = {
    generateCreativeText: async (prompt) => {
      courtPrompt = prompt
      return {
        text: JSON.stringify({
          selectedCandidateId: 'candidate-pass',
          summary: 'One concept passes; the other needs a focused revision.',
          reviews: [
            {
              candidateId: 'candidate-pass',
              criterionScores: criterionScores(90),
              verdict: 'advance',
              rationale: ['The concept meets the brief.'],
              strengths: ['Clear execution.'],
              weaknesses: ['None material.'],
              nextActions: ['Proceed to production.'],
            },
            {
              candidateId: 'candidate-revise',
              criterionScores: criterionScores(70),
              verdict: 'revise',
              rationale: ['The central idea is not yet clear.'],
              strengths: ['Relevant audience tension.'],
              weaknesses: ['The execution mechanism is vague.'],
              nextActions: ['Clarify how the visual reveals the benefit.'],
            },
          ],
        }),
      }
    },
  }

  const result = await judgeConceptCandidates({
    goal: 'Create a clear campaign',
    brief: 'Audience wants a useful product.',
    insight: 'People value clarity.',
    candidates,
    context: {
      domain: 'Advertising',
      problem: 'Review a campaign concept.',
      target: 'General audience',
      language: 'en',
      provider,
    },
  })

  assert.match(courtPrompt, /Critic v1 advisory calibration/)
  for (const dimension of [
    'brief relevance',
    'clarity',
    'distinctiveness',
    'evidence support',
    'coherence',
    'execution feasibility',
  ]) {
    assert.ok(courtPrompt.includes(dimension), `missing advisory dimension: ${dimension}`)
  }
  assert.match(courtPrompt, /rating each dimension from 1 to 5/)
  assert.match(courtPrompt, /must not change the backend-calculated rubric score/)
  assert.match(courtPrompt, /map pass to the existing advance verdict/)
  assert.match(courtPrompt, /revise to the existing revise verdict\. Preserve reject/)
  assert.match(courtPrompt, /one short, practical improvement note/)
  assert.match(courtPrompt, /Do not return these 1-to-5 ratings or add response fields/)
  assert.equal(result.reviews[0].verdict, 'advance')
  assert.equal(result.reviews[1].verdict, 'revise')
  assert.ok(result.reviews[1].nextActions[0].length > 0)
  assert.deepEqual(Object.keys(result.reviews[0]).sort(), [
    'candidateId',
    'criterionScores',
    'nextActions',
    'rationale',
    'score',
    'strengths',
    'verdict',
    'weaknesses',
  ])
})
