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

test('Concept JSON missing tagline and optional fields is healed deterministically', async () => {
  const concept = await mapConcept('A familiar routine can begin differently.', contextFor(JSON.stringify({
    title: 'A different beginning',
  })))
  assert.equal(concept.title, 'A different beginning')
  assert.equal(concept.tagline, 'A response to the supplied brief')
  assert.ok(concept.coreIdea.includes('A repetitive routine'))
  assert.ok(concept.coreIdea.includes('A familiar routine can begin differently.'))
  assert.ok(concept.visualNotes)
  assert.ok(concept.emotionalArc)
  assert.ok(concept.targetParadox)
})
