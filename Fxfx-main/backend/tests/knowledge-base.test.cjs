'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const { calculateRelevance } = require('../dist/modules/knowledge-base.js')

test('knowledge relevance counts literal terms containing regular-expression syntax', () => {
  assert.equal(calculateRelevance('[DAC cleaning', '[dac] cleaning, [dac]'), 3)
})
