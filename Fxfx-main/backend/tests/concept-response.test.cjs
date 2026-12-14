'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')

const { mapConcept } = require('../dist/modules/concept-mapper.js')
const { InvalidProviderOutputError } = require('../dist/utils/generation.js')

function contextFor(text) {
  return {
    domain: 'consumer goods',
    problem: 'A repetitive routine',
    target: 'young adults',
    language: 'en',
    provider: {
      generateCreativeText: async () => ({ text }),
    },
  }
}

test('truncated Concept JSON becomes an explicit provider-output error, never a successful Concept', async () => {
  await assert.rejects(
    mapConcept('A familiar routine can begin differently.', contextFor('{"title":"unfinished"')),
    error => {
      assert.ok(error instanceof InvalidProviderOutputError)
      assert.equal(error.status, 502)
      assert.equal(error.code, 'PROVIDER_OUTPUT_INVALID')
      assert.match(error.message, /incomplete JSON/)
      return true
    },
  )
})

test('Concept uses the insight as grounding context when the context problem is the generic default', async () => {
  const insight = 'Product: Reusable water bottle\nChallenge: People working from home forget to drink water.'
  const context = {
    ...contextFor(JSON.stringify({
      title: 'A Deliberate Pause',
      tagline: 'A pause for focused work',
      coreIdea: 'A chosen pause makes drinking water a visible part of focused work.',
      visualNotes: 'A home worker pauses during focused work.',
      creativeDevice: 'The pause itself frames the moment.',
      emotionalArc: 'From distraction to awareness.',
      targetParadox: 'Focused work can make drinking water easy to forget.',
      lateralThinkingTechniques: ['Reversal'],
    })),
    problem: 'creative challenge',
  }

  const concept = await mapConcept({ mainInsight: insight }, context)

  assert.equal(concept.canonicalContext.rawBrief, insight)
})

test('Concept preserves an explicit problem as grounding context', async () => {
  const problem = 'A reusable water bottle for remote workers who forget to hydrate during focused work.'
  const context = {
    ...contextFor(JSON.stringify({
      title: 'A Deliberate Pause',
      tagline: 'A pause for focused work',
      coreIdea: 'A chosen pause makes drinking water a visible part of focused work.',
      visualNotes: 'A home worker pauses during focused work.',
      creativeDevice: 'The pause itself frames the moment.',
      emotionalArc: 'From distraction to awareness.',
      targetParadox: 'Focused work can make drinking water easy to forget.',
      lateralThinkingTechniques: ['Reversal'],
    })),
    problem,
  }

  const concept = await mapConcept({ mainInsight: 'A chosen hydration pause can fit a focused workday.' }, context)

  assert.equal(concept.canonicalContext.rawBrief, problem)
})

test('Concept JSON missing required fields is rejected as invalid provider output', async () => {
  await assert.rejects(
    mapConcept('A familiar routine can begin differently.', contextFor(JSON.stringify({
      title: 'A different beginning',
    }))),
    error => {
      assert.ok(error instanceof InvalidProviderOutputError)
      assert.equal(error.status, 502)
      assert.equal(error.code, 'PROVIDER_OUTPUT_INVALID')
      assert.match(error.message, /omitted required field "tagline"/)
      return true
    },
  )
})
