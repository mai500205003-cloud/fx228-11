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

test('Concept JSON missing required fields is rejected as invalid provider output', async () => {
  await assert.rejects(
    mapConcept('A familiar routine can begin differently.', contextFor(JSON.stringify({
      title: 'A different beginning',
    }))),
    error => {
      assert.ok(error instanceof InvalidProviderOutputError)
      assert.equal(error.status, 502)
      assert.match(error.message, /omitted required field "tagline"/)
      return true
    },
  )
})
