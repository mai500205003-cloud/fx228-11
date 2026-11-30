'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')

const environmentNames = [
  'AI_PROVIDER', 'OPENROUTER_API_KEY', 'OPENROUTER_MODEL',
  'OPENROUTER_INPUT_COST_USD_PER_1K', 'OPENROUTER_OUTPUT_COST_USD_PER_1K',
  'GROQ_API_KEY', 'GROQ_MODEL', 'GROQ_MODELS',
  'GROQ_MODEL_CANDIDATE_GENERATION', 'GROQ_MODEL_CRITIQUE',
  'GROQ_MODEL_FINAL_ARTIFACT', 'GROQ_MODEL_UTILITY',
  'GROQ_INPUT_COST_USD_PER_1K', 'GROQ_OUTPUT_COST_USD_PER_1K',
  'GEMINI_API_KEY', 'OPENAI_API_KEY', 'OPENROUTER_API_KEY', 'XAI_API_KEY',
  'AI_AUTO_PROVIDER_ORDER', 'AI_MAX_OUTPUT_TOKENS', 'AI_PROVIDER_TIMEOUT_MS',
  'AI_TEMPERATURE', 'AI_RUN_BUDGET_USD', 'AI_CALL_BUDGET_USD', 'TEXTFX_COMBINED_RESERVATION_USD',
]
const originalEnv = new Map(environmentNames.map(name => [name, process.env[name]]))
const originalFetch = global.fetch
let requests = []
let fetchResponse
let delayUntilAbort = false

global.fetch = async (url, options) => {
  requests.push({ url: String(url), options })
  if (delayUntilAbort) {
    return new Promise((_, reject) => {
      options.signal.addEventListener('abort', () => reject(new Error('aborted by gateway timeout')), { once: true })
    })
  }
  return fetchResponse
}

const {
  callLLM,
  createGatewayBudgetContext,
  getActiveProviderLabel,
  getGatewayCallHistory,
  getProviderRuntimeStatus,
  getProviderStatus,
  resetProviderHealthForTests,
  withGatewayTask,
} = require('../dist/gateway/llm-gateway.js')

function providerResponse({ text = 'Groq response', model = 'openai/gpt-oss-120b', finishReason = 'stop', usage } = {}) {
  const payload = {
    model,
    choices: [{ message: { content: text }, finish_reason: finishReason }],
  }
  if (usage !== undefined) payload.usage = usage
  else payload.usage = { prompt_tokens: 11, completion_tokens: 7 }
  return new Response(JSON.stringify(payload), { status: 200, headers: { 'Content-Type': 'application/json' } })
}

test.after(() => {
  global.fetch = originalFetch
  for (const [name, value] of originalEnv) {
    if (value === undefined) delete process.env[name]
    else process.env[name] = value
  }
})

test.afterEach(() => resetProviderHealthForTests())

test.beforeEach(() => {
  for (const name of environmentNames) delete process.env[name]
  process.env.AI_MAX_OUTPUT_TOKENS = '128'
  process.env.AI_PROVIDER_TIMEOUT_MS = '1000'
  requests = []
  fetchResponse = providerResponse()
  delayUntilAbort = false
})

test('missing Groq credentials fail clearly before any provider request', async () => {
  await assert.rejects(
    callLLM('prompt', 'system', createGatewayBudgetContext('missing-groq-key')),
    error => {
      assert.equal(error.code, 'PROVIDER_NOT_CONFIGURED')
      assert.equal(error.status, 503)
      assert.match(error.message, /GROQ_API_KEY/)
      return true
    },
  )
  assert.equal(requests.length, 0)
  assert.deepEqual(getProviderStatus().map(({ id, configured }) => ({ id, configured })), [
    { id: 'groq', configured: false },
    { id: 'openrouter', configured: false },
  ])
  assert.equal(getProviderRuntimeStatus()[0].health, 'not-configured')
  assert.equal(getActiveProviderLabel(), 'Groq (not configured)')
})

test('configured credentials are reported as unverified until a successful provider request', async () => {
  process.env.GROQ_API_KEY = 'groq-test-secret'
  assert.equal(getProviderRuntimeStatus()[0].configured, true)
  assert.equal(getProviderRuntimeStatus()[0].health, 'unknown')
  assert.equal(getActiveProviderLabel(), 'Groq')
})

test('default Groq model is openai/gpt-oss-120b when no model override is configured', async () => {
  process.env.GROQ_API_KEY = 'groq-test-secret'
  fetchResponse = providerResponse()

  const response = await callLLM('default model prompt', 'system prompt', createGatewayBudgetContext('groq-default-model'))

  assert.equal(JSON.parse(requests[0].options.body).model, 'openai/gpt-oss-120b')
  assert.equal(response.model, 'openai/gpt-oss-120b')
})

test('AI_PROVIDER=openrouter overrides request provider and model and routes only to OpenRouter', async () => {
  process.env.AI_PROVIDER = 'openrouter'
  process.env.OPENROUTER_API_KEY = 'openrouter-test-secret'
  process.env.OPENROUTER_MODEL = 'provider/model-test'
  process.env.GROQ_API_KEY = 'groq-must-not-be-used'
  process.env.GROQ_MODEL = 'groq/model-must-not-be-used'
  fetchResponse = providerResponse({ model: 'provider/model-test', text: 'OpenRouter response' })

  const tasks = ['candidate-generation', 'critique', 'final-artifact', 'utility']
  for (const task of tasks) {
    fetchResponse = providerResponse({ model: 'provider/model-test', text: `OpenRouter response ${task}` })
    const context = withGatewayTask(
      createGatewayBudgetContext(`openrouter-active-${task}`, { providerId: 'groq', model: 'groq/request-model' }),
      task,
    )
    const response = await callLLM(`user prompt ${task}`, 'system prompt', context)
    assert.equal(response.provider, 'OpenRouter')
    assert.equal(response.model, 'provider/model-test')
  }
  assert.ok(requests.every(request => request.url === 'https://openrouter.ai/api/v1/chat/completions'))
  assert.ok(requests.every(request => request.options.headers.Authorization === 'Bearer openrouter-test-secret'))
  assert.ok(requests.every(request => JSON.parse(request.options.body).model === 'provider/model-test'))
  assert.deepEqual(JSON.parse(requests[0].options.body).response_format, { type: 'json_object' })
  assert.ok(requests.slice(1).every(request => JSON.parse(request.options.body).response_format === undefined))
  assert.equal(getActiveProviderLabel(), 'OpenRouter')
  assert.equal(getProviderRuntimeStatus().find(provider => provider.id === 'openrouter').health, 'healthy')
  assert.equal(requests.length, tasks.length)
  assert.equal(requests.some(item => item.url.includes('api.groq.com')), false)
})

test('OpenRouter response formatting is isolated by generation task in the cache key', async () => {
  process.env.AI_PROVIDER = 'openrouter'
  process.env.OPENROUTER_API_KEY = 'openrouter-test-secret'
  process.env.OPENROUTER_MODEL = 'provider/model-test'
  fetchResponse = providerResponse({ model: 'provider/model-test' })
  const budget = createGatewayBudgetContext('openrouter-task-cache')

  await callLLM('same prompt', 'same system', withGatewayTask(budget, 'candidate-generation'))
  fetchResponse = providerResponse({ model: 'provider/model-test' })
  await callLLM('same prompt', 'same system', withGatewayTask(budget, 'utility'))

  assert.equal(requests.length, 2)
  assert.deepEqual(JSON.parse(requests[0].options.body).response_format, { type: 'json_object' })
  assert.equal(JSON.parse(requests[1].options.body).response_format, undefined)
})

test('OpenRouter configuration errors do not fall back to configured Groq credentials', async () => {
  process.env.AI_PROVIDER = 'openrouter'
  process.env.GROQ_API_KEY = 'groq-must-not-be-used'
  process.env.GROQ_MODEL = 'openai/gpt-oss-120b'

  await assert.rejects(
    callLLM('prompt', 'system', createGatewayBudgetContext('openrouter-missing-key')),
    error => {
      assert.equal(error.code, 'PROVIDER_NOT_CONFIGURED')
      assert.match(error.message, /OPENROUTER_API_KEY/)
      return true
    },
  )
  assert.equal(requests.length, 0)
})

test('OpenRouter requires its configured model and never defaults to a Groq model', async () => {
  process.env.AI_PROVIDER = 'openrouter'
  process.env.OPENROUTER_API_KEY = 'openrouter-test-secret'
  process.env.GROQ_API_KEY = 'groq-must-not-be-used'
  process.env.GROQ_MODEL = 'openai/gpt-oss-120b'

  await assert.rejects(
    callLLM('prompt', 'system', createGatewayBudgetContext('openrouter-missing-model')),
    /OPENROUTER_MODEL must be set/,
  )
  assert.equal(requests.length, 0)
})

test('OpenRouter provider errors never retry through Groq', async () => {
  process.env.AI_PROVIDER = 'openrouter'
  process.env.OPENROUTER_API_KEY = 'openrouter-test-secret'
  process.env.OPENROUTER_MODEL = 'provider/model-test'
  process.env.GROQ_API_KEY = 'groq-must-not-be-used'
  fetchResponse = new Response(JSON.stringify({ error: { code: 'upstream_error', type: 'server_error' } }), {
    status: 503,
    headers: { 'Content-Type': 'application/json', 'Retry-After': '3' },
  })

  await assert.rejects(
    callLLM('prompt', 'system', createGatewayBudgetContext('openrouter-no-fallback')),
    error => {
      assert.equal(error.provider, 'OpenRouter')
      assert.equal(error.status, 503)
      assert.equal(error.responseMetadata.retryAfter, '3')
      return true
    },
  )
  assert.equal(requests.length, 1)
  assert.equal(requests[0].url, 'https://openrouter.ai/api/v1/chat/completions')
})

test('successful generation authenticates only to Groq with the selected model and configured limits', async () => {
  process.env.GROQ_API_KEY = 'groq-test-secret'
  process.env.GROQ_MODEL = 'openai/gpt-oss-120b'
  process.env.AI_TEMPERATURE = '0.25'
  fetchResponse = providerResponse({ text: 'actual fixture completion' })

  const response = await callLLM('user prompt', 'system prompt', createGatewayBudgetContext('groq-success'))
  const request = requests[0]
  const body = JSON.parse(request.options.body)
  assert.equal(request.url, 'https://api.groq.com/openai/v1/chat/completions')
  assert.equal(request.options.method, 'POST')
  assert.equal(request.options.headers.Authorization, 'Bearer groq-test-secret')
  assert.equal(request.options.headers['Content-Type'], 'application/json')
  assert.deepEqual(body.messages, [
    { role: 'system', content: 'system prompt' },
    { role: 'user', content: 'user prompt' },
  ])
  assert.equal(body.model, 'openai/gpt-oss-120b')
  assert.equal(body.temperature, 0.25)
  assert.equal(body.max_tokens, 128)
  assert.equal(request.options.body.includes('groq-test-secret'), false)
  assert.equal(response.text, 'actual fixture completion')
  assert.equal(response.provider, 'Groq')
  assert.equal(response.model, 'openai/gpt-oss-120b')
  assert.deepEqual(response.usage, { promptTokens: 11, completionTokens: 7, totalTokens: 18 })
  assert.equal(getProviderRuntimeStatus()[0].health, 'healthy')
})

test('legacy provider credentials and routing settings never enable another adapter', async () => {
  process.env.GEMINI_API_KEY = 'unused-gemini-test-key'
  process.env.OPENAI_API_KEY = 'unused-openai-test-key'
  process.env.OPENROUTER_API_KEY = 'unused-openrouter-test-key'
  process.env.XAI_API_KEY = 'unused-xai-test-key'
  process.env.AI_AUTO_PROVIDER_ORDER = 'openai,openrouter,gemini'

  await assert.rejects(
    callLLM('prompt', 'system', createGatewayBudgetContext('no-legacy-credentials')),
    /GROQ_API_KEY/,
  )
  assert.deepEqual(getProviderStatus().map(provider => provider.id), ['groq', 'openrouter'])
  assert.equal(requests.length, 0)
})

test('Groq provider errors expose safe metadata and never fall back', async () => {
  process.env.GROQ_API_KEY = 'groq-test-secret'
  fetchResponse = new Response(JSON.stringify({
    error: {
      code: 'authentication_failed',
      type: 'authentication_error',
      message: 'upstream detail that must not be surfaced',
    },
  }), { status: 401, headers: { 'Content-Type': 'application/json' } })

  await assert.rejects(
    callLLM('prompt', 'system', createGatewayBudgetContext('groq-provider-error')),
    error => {
      assert.equal(error.status, 401)
      assert.equal(error.provider, 'Groq')
      assert.equal(error.message, 'Groq request failed (HTTP 401).')
      assert.deepEqual(error.responseMetadata, { code: 'authentication_failed', type: 'authentication_error' })
      assert.doesNotMatch(error.message, /upstream detail/)
      return true
    },
  )
  assert.equal(requests.length, 1)
  const history = getGatewayCallHistory(10).find(item => item.runId === 'groq-provider-error')
  assert.deepEqual(history.providerResponse, { status: 401, code: 'authentication_failed', type: 'authentication_error' })
  assert.doesNotMatch(JSON.stringify(history), /upstream detail/)
})

test('timeout aborts the Groq request once and returns a clear error without fallback', async () => {
  process.env.GROQ_API_KEY = 'groq-test-secret'
  delayUntilAbort = true

  await assert.rejects(
    callLLM('prompt', 'system', createGatewayBudgetContext('groq-timeout')),
    /Groq request timed out after 1000ms/,
  )
  assert.equal(requests.length, 1)
  assert.equal(requests[0].options.signal.aborted, true)
})

test('invalid, empty, truncated, and incomplete Groq responses fail instead of succeeding', async () => {
  process.env.GROQ_API_KEY = 'groq-test-secret'
  const malformedResponses = [
    { body: 'not json', message: /Groq returned invalid JSON/ },
    { body: JSON.stringify([]), message: /Groq returned an invalid response/ },
    { body: JSON.stringify({ model: 'openai/gpt-oss-120b', choices: [] }), message: /incomplete \(finish reason: unknown\)/ },
    { body: JSON.stringify({ model: 'openai/gpt-oss-120b', choices: [{ message: { content: '' }, finish_reason: 'stop' }] }), message: /Groq returned no text/ },
    { body: JSON.stringify({ choices: [{ message: { content: 'text' }, finish_reason: 'stop' }] }), message: /omitted the model name/ },
    { body: JSON.stringify({ model: 'openai/gpt-oss-120b', choices: [{ message: { content: 'partial' }, finish_reason: 'length' }] }), message: /truncated/ },
  ]

  for (const [index, fixture] of malformedResponses.entries()) {
    resetProviderHealthForTests()
    fetchResponse = new Response(fixture.body, { status: 200, headers: { 'Content-Type': 'application/json' } })
    await assert.rejects(
      callLLM('prompt', 'system', createGatewayBudgetContext(`groq-invalid-${index}`)),
      fixture.message,
    )
  }
  assert.equal(requests.length, malformedResponses.length)
})

test('only approved Groq models are selectable and non-Groq providers are rejected before fetch', async () => {
  process.env.GROQ_API_KEY = 'groq-test-secret'
  process.env.GROQ_MODELS = 'openai/gpt-oss-120b,custom-groq-model'

  await assert.rejects(
    callLLM('prompt', 'system', createGatewayBudgetContext('groq-bad-model', { providerId: 'groq', model: 'unknown-model' })),
    /not enabled for Groq/,
  )
  await assert.rejects(
    callLLM('prompt', 'system', createGatewayBudgetContext('unsupported-provider', { providerId: 'openai' })),
    /Unsupported provider/,
  )
  assert.equal(requests.length, 0)
})
