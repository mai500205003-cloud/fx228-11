'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const { parseJsonObject } = require('../dist/utils/generation.js')

test('JSON parsing removes trailing commas without changing values', () => {
  const parsed = parseJsonObject(
    '{"title":"Idea", "items":[{"name":"one",},],}',
    'Fixture',
  )

  assert.deepEqual(parsed, { title: 'Idea', items: [{ name: 'one' }] })
})

test('JSON parsing completes simple missing quotes and closing containers', () => {
  assert.deepEqual(
    parseJsonObject('{"message":"hello', 'Fixture'),
    { message: 'hello' },
  )
  assert.deepEqual(
    parseJsonObject('{"text":"}","message":"hello', 'Fixture'),
    { text: '}', message: 'hello' },
  )
  assert.deepEqual(
    parseJsonObject('{"items":[{"value":1}', 'Fixture'),
    { items: [{ value: 1 }] },
  )
  assert.deepEqual(
    parseJsonObject('{"items":[1,2,', 'Fixture'),
    { items: [1, 2] },
  )
})

test('JSON parsing still rejects unsupported syntax and invalid object structures', () => {
  assert.throws(() => parseJsonObject('{name:"value"}', 'Fixture'), /invalid JSON/)
  assert.throws(() => parseJsonObject("{'name':'value'}", 'Fixture'), /invalid JSON/)
  assert.throws(() => parseJsonObject('{"name":}', 'Fixture'), /invalid JSON/)
  assert.throws(() => parseJsonObject('{"items":[1}', 'Fixture'), /invalid JSON/)
  assert.throws(() => parseJsonObject('{"message":"hello}', 'Fixture'), /incomplete JSON/)
  assert.throws(() => parseJsonObject('{"message":"hello' + '\\', 'Fixture'), /incomplete JSON/)
  assert.throws(() => parseJsonObject('[]', 'Fixture'), /must be a JSON object/)
})
