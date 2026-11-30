'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const originalFetch = global.fetch
const providerRequests = []
global.fetch = async (url, options) => {
  const body = JSON.parse(options.body)
  providerRequests.push({ url: String(url), headers: options.headers, body })
  await new Promise(resolve => setTimeout(resolve, 20))
  return new Response(JSON.stringify({
    model: body.model,
    choices: [{ message: { content: `generated:${body.messages[1].content}` }, finish_reason: 'stop' }],
    usage: { prompt_tokens: 4, completion_tokens: 3, total_tokens: 7 },
  }), { status: 200, headers: { 'Content-Type': 'application/json' } })
}
test.after(() => { global.fetch = originalFetch })

process.env.GROQ_API_KEY = 'test-groq-key'
process.env.GROQ_MODEL = 'openai/gpt-oss-120b'
delete process.env.AI_PROVIDER
delete process.env.OPENROUTER_API_KEY
delete process.env.OPENROUTER_MODEL
process.env.AI_TEMPERATURE = '0.25'
process.env.AI_MAX_OUTPUT_TOKENS = '128'

const { callLLM, createGatewayBudgetContext, gateway, getGatewayCallHistory, getGatewayStats, withGatewayTask } = require('../dist/gateway/llm-gateway.js')

test('Groq gateway routes requests and counts cache hits and in-flight deduplication', async () => {
  const context = createGatewayBudgetContext('cache-run')
  const first = await gateway.generateCreativeText('same prompt', 'system rules', context)
  assert.equal(first.text, 'generated:same prompt')
  assert.equal(first.model, 'openai/gpt-oss-120b')

  const cached = await callLLM('same prompt', 'system rules', context)
  assert.equal(cached.text, first.text)
  assert.equal(cached.cacheHit, true)
  assert.equal(cached.latencyMs, 0)

  const concurrent = await Promise.all([
    callLLM('concurrent prompt', 'system rules', context),
    callLLM('concurrent prompt', 'system rules', context),
  ])
  assert.equal(concurrent[0].text, concurrent[1].text)
  assert.equal(concurrent[0].cacheHit, false)
  assert.equal(concurrent[1].cacheHit, false)

  assert.equal(providerRequests.length, 2, 'cache and deduplication avoid duplicate Groq requests')
  assert.ok(providerRequests.every(request => request.url === 'https://api.groq.com/openai/v1/chat/completions'))
  assert.ok(providerRequests.every(request => request.headers.Authorization === 'Bearer test-groq-key'))
  assert.ok(providerRequests.every(request => request.body.temperature === 0.25))
  assert.ok(providerRequests.every(request => request.body.max_tokens === 128))

  const stats = getGatewayStats()
  assert.equal(stats.totalCalls, 4)
  assert.equal(stats.cacheHits, 1)
  assert.equal(stats.cacheHitRate, 0.25)
  assert.equal(stats.dedupHits, 1)
  assert.equal(stats.cacheSize, 2)
  assert.equal(stats.inflight, 0)
  assert.equal(stats.providers.Groq.totalCalls, 2)
  assert.deepEqual(Object.keys(stats.providers), ['Groq'])
})

test('Groq model routing is configurable by task and recorded in call provenance', async () => {
  const taskModels = {
    'candidate-generation': ['GROQ_MODEL_CANDIDATE_GENERATION', 'candidate-model-test'],
    critique: ['GROQ_MODEL_CRITIQUE', 'critique-model-test'],
    'final-artifact': ['GROQ_MODEL_FINAL_ARTIFACT', 'final-model-test'],
    utility: ['GROQ_MODEL_UTILITY', 'utility-model-test'],
  }
  for (const [envName, model] of Object.values(taskModels)) process.env[envName] = model
  const start = providerRequests.length
  const historyStart = getGatewayCallHistory(500).length
  for (const task of Object.keys(taskModels)) {
    const context = withGatewayTask(createGatewayBudgetContext(`routing-${task}`, { promptVersion: 'prompt-routing-test' }), task)
    const response = await callLLM(`routing prompt ${task}`, 'routing system', context)
    assert.equal(response.model, taskModels[task][1])
  }
  assert.deepEqual(providerRequests.slice(start).map(request => request.body.model), Object.values(taskModels).map(([, model]) => model))
  const records = getGatewayCallHistory(500).slice(historyStart)
  assert.deepEqual(records.map(item => item.task), Object.keys(taskModels))
  assert.ok(records.every(item => item.promptVersion === 'prompt-routing-test'))
  assert.equal(getGatewayStats().routing.version, 'provider-selection-v1')
})