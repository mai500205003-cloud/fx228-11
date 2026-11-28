'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const http = require('node:http')

const tempHome = fs.mkdtempSync(path.join(os.tmpdir(), 'textfx-pipeline-e2e-'))
const savedEnv = new Map([
  'HOME',
  'TEXTFX_API_KEY',
  'GROQ_API_KEY',
  'AI_RUN_BUDGET_USD',
  'AI_CALL_BUDGET_USD',
  'AI_MAX_OUTPUT_TOKENS',
  'AI_TEMPERATURE',
  'TEXTFX_BROWSER_ENABLED',
  'TEXTFX_BROWSER_ALLOWED_HOSTS',
  'TEXTFX_BROWSER_TOKEN',
  'TEXTFX_BROWSER_DATA_DIR',
].map(name => [name, process.env[name]]))
process.env.HOME = tempHome
process.env.TEXTFX_BROWSER_DATA_DIR = path.join(tempHome, 'browser-research')
process.env.TEXTFX_API_KEY = 'pipeline-test-key'
process.env.GROQ_API_KEY = 'pipeline-groq-test-key'
process.env.AI_RUN_BUDGET_USD = '0.75'
process.env.AI_CALL_BUDGET_USD = '0.08'
process.env.AI_MAX_OUTPUT_TOKENS = '512'

const originalFetch = global.fetch
const providerRequests = []
let scenario = 'success'
let selectedProvider = 'groq'
let selectedModel = 'llama-3.3-70b-versatile'
global.fetch = async (url, options) => {
  const providerUrl = String(url)
  if (!providerUrl.startsWith('https://api.groq.com/')) return originalFetch(url, options)

  const body = JSON.parse(options.body)
  const prompt = body.messages[1].content
  providerRequests.push({ body, prompt, signal: options.signal })

  if (scenario === 'http-429') return new Response('provider secret response', { status: 429 })
  if (scenario === 'http-503') return new Response('provider secret response', { status: 503 })
  if (scenario === 'network-timeout') throw new Error('simulated provider timeout')
  if (scenario === 'request-cancelled') {
    return new Promise((_, reject) => {
      options.signal.addEventListener('abort', () => reject(new Error('simulated provider cancellation')), { once: true })
    })
  }
  if (scenario === 'truncated-debate' && prompt.includes('Create a concise debate')) {
    return providerResponse({ content: '{"voices":[', finishReason: 'length' })
  }
  if (scenario === 'empty' && prompt.includes('Use provocation')) {
    return providerResponse({ content: '', finishReason: 'stop' })
  }
  if (scenario === 'invalid-json' && prompt.includes('Use provocation')) {
    return providerResponse({ content: 'not valid json', finishReason: 'stop' })
  }
  if (scenario === 'invalid-envelope' && prompt.includes('Use provocation')) {
    return new Response('not valid provider JSON', { status: 200, headers: { 'Content-Type': 'application/json' } })
  }
  if (scenario === 'unexpected-finish' && prompt.includes('Use provocation')) {
    return providerResponse({ content: '{"provocation":"blocked"}', finishReason: 'content_filter' })
  }
  if (scenario === 'invalid-schema' && prompt.includes('Use provocation')) {
    return providerResponse({ content: JSON.stringify({ provocation: 'Only one field.' }), finishReason: 'stop' })
  }
  if (scenario === 'invalid-concept' && prompt.includes('Transform this strategic insight')) {
    return providerResponse({ content: JSON.stringify({ title: 'Incomplete concept' }), finishReason: 'stop' })
  }
  if (scenario === 'invalid-script' && prompt.includes('Write a cinematic 30-second screenplay')) {
    return providerResponse({ content: JSON.stringify({ script: 'Incomplete script' }), finishReason: 'stop' })
  }

  const content = fixtureFor(prompt)
  return providerResponse({
    content,
    finishReason: 'stop',
    includeUsage: scenario !== 'missing-usage',
  })
}

function providerResponse({ content, finishReason, includeUsage = true }) {
  const payload = {
    model: selectedModel,
    choices: [{ message: { content }, finish_reason: finishReason }],
  }
  if (includeUsage) payload.usage = { prompt_tokens: 80, completion_tokens: 60 }
  return new Response(JSON.stringify(payload), { status: 200, headers: { 'Content-Type': 'application/json' } })
}

function fixtureFor(prompt) {
  if (prompt.includes('Use provocation')) {
    return JSON.stringify({ provocation: 'Reverse the expected cue', reversal: 'Make the pause rewarding', opportunity: 'Create a caring ritual', creativeInsight: 'Care can feel self-directed' })
  }
  if (prompt.includes('Create original cross-domain analogies')) {
    return JSON.stringify({ analogies: [{ sourceField: 'Gardening', sharedPrinciple: 'Gentle repetition', application: 'Nurture a small routine', metaphor: 'A daily seedling' }] })
  }
  if (prompt.includes('Choose an unexpected random stimulus')) {
    return JSON.stringify({ randomWord: 'Pebble', forcedConnection: 'Small reminders gather meaning', visualMetaphor: 'A trail of pebbles', unexpectedAngle: 'A quiet moment becomes visible' })
  }
  if (prompt.includes('Explore the positive and negative extremes')) {
    return JSON.stringify({ extremePositive: 'Hydration happens effortlessly', extremeNegative: 'Reminders disappear', desirableMiddle: 'One gentle cue', paradox: 'A pause restores focus' })
  }
  if (prompt.includes('Turn the constraint itself into a solution')) {
    return JSON.stringify({ constraint: 'Reminders feel nagging', reversal: 'Let users choose the cue', opportunity: 'Make care feel personal', insight: 'Choice turns a cue into care' })
  }
  if (prompt.includes('Synthesize these five lateral-thinking outputs')) {
    return JSON.stringify({ synthesizedInsight: 'A chosen pause makes care feel rewarding.', creativeBreakthrough: 'Turn hydration into a quiet moment of care.' })
  }
  if (prompt.includes('Create a concise debate')) {
    return JSON.stringify({
      voices: [
        { agent: 'Creative Rebel', stance: 'Reject nagging', sharpCritique: 'Cues interrupt focus', contribution: 'Make the bottle respond gently' },
        { agent: 'Strategy Master', stance: 'Keep choice central', sharpCritique: 'Avoid another notification', contribution: 'Reward a chosen pause', trendAngle: 'No event', liveEventCite: 'No event' },
        { agent: 'Picky Client', stance: 'Show the ritual', sharpCritique: 'Benefit must be clear', contribution: 'Make progress visible' },
      ],
      conflictPoint: 'Visibility versus interruption',
      resolution: 'Use a chosen, quiet cue',
      debateSummary: 'Choice makes hydration caring',
      trendConnection: 'No event',
      liveEventUsed: '',
      finalMasterpiece: {
        headline: 'A Moment for You',
        tagline: 'Care, one sip at a time',
        coreIdea: 'A reusable bottle turns hydration into a chosen ritual.',
        emotionalTruth: 'Small acts can restore attention.',
        creativeDevice: 'A soft glow follows each chosen sip.',
        visualNotes: 'A focused worker pauses in warm daylight.',
      },
    })
  }
  if (prompt.includes('Create visual aesthetics')) {
    return JSON.stringify({
      midjourneyPrompt: 'Warm home office, reusable bottle, cinematic daylight',
      negativePrompt: 'No clutter',
      styleKeywords: ['natural', 'warm', 'cinematic'],
      colorPalette: ['#ffffff', '#b9d8d0', '#334455'],
      mood: 'Calm and caring',
      aspectRatio: '16:9',
      version: '1.0',
      trendInfluence: 'No event',
    })
  }
  if (prompt.includes('Transform this strategic insight into an original creative concept.')) {
    return JSON.stringify({
      title: 'The Quiet Sip',
      tagline: 'A little care, on your terms',
      coreIdea: 'A reusable bottle makes a chosen hydration pause feel rewarding.',
      visualNotes: 'A soft light marks each intentional sip.',
      creativeDevice: 'A subtle bottle glow rewards a chosen pause.',
      emotionalArc: 'From focused neglect to gentle self-care.',
      targetParadox: 'Workers ignore reminders but welcome chosen rituals.',
      lateralThinkingTechniques: ['Reversal', 'Ritual'],
    })
  }
  if (prompt.includes('Write a cinematic 30-second screenplay')) {
    return JSON.stringify({
      script: 'A remote worker ignores a buzzing reminder. They notice the bottle, choose a sip, and return to work refreshed.',
      beats: ['recognition', 'transformation', 'arrival'],
      cameraLanguage: 'A close-up opens into a warm, calm frame.',
      narrativeStrategy: 'Show the choice through one quiet action.',
      emotionalTurning: 'The pause becomes an act of care.',
      lateralThinkingTechniques: ['Ritual', 'Visual reversal'],
    })
  }
  throw new Error(`Unexpected production-stage prompt: ${prompt.slice(0, 80)}`)
}

const { app } = require('../dist/index.js')
const { getGatewayCallHistory, getGatewayStats, resetProviderHealthForTests } = require('../dist/gateway/llm-gateway.js')
const { makeEvidence, saveBrowserResearch } = require('../dist/browser/browser-service.js')
const { getApiSessionIdentity } = require('../dist/utils/api-session.js')
const server = http.createServer(app)
let baseUrl

test.before(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  baseUrl = `http://127.0.0.1:${server.address().port}`
})

test.after(async () => {
  global.fetch = originalFetch
  server.closeAllConnections()
  await new Promise(resolve => server.close(resolve))
  fs.rmSync(tempHome, { recursive: true, force: true })
  for (const [name, value] of savedEnv) {
    if (value === undefined) delete process.env[name]
    else process.env[name] = value
  }
})

async function postPipeline(attachment) {
  const headers = attachment ? sessionHeaders(attachment.session) : {}
  headers['content-type'] = 'application/json'
  if (!attachment) headers.authorization = 'Bearer pipeline-test-key'
  if (attachment) headers['x-textfx-browser-token'] = `Bearer ${process.env.TEXTFX_BROWSER_TOKEN}`
  return global.fetch(`${baseUrl}/api/full-pipeline`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      brief: 'Product: a reusable water bottle for people working from home. Audience: remote workers who forget to drink water during focused work. Challenge: reminders feel nagging and are ignored. Goal: make hydration feel like a small, rewarding ritual of care.',
      provider: selectedProvider,
      model: selectedModel,
      language: 'en',
      ...(attachment ? { browserResearchId: attachment.researchId } : {}),
    }),
  })
}

async function createSession() {
  const response = await global.fetch(`${baseUrl}/api/session`, {
    method: 'POST',
    headers: { origin: 'http://localhost:5000', 'content-type': 'application/json' },
    body: JSON.stringify({ apiKey: 'pipeline-test-key' }),
  })
  assert.equal(response.status, 200)
  const cookie = (response.headers.get('set-cookie') || '').split(';')[0]
  assert.ok(cookie.startsWith('textfx_session='))
  const identity = getApiSessionIdentity({
    header: name => name.toLowerCase() === 'cookie' ? cookie : undefined,
    socket: { remoteAddress: '127.0.0.1' },
  })
  assert.ok(identity)
  return { cookie, identity }
}

function sessionHeaders(session) {
  return { origin: 'http://localhost:5000', cookie: session.cookie }
}

async function saveResearchFor(session, text = 'RESEARCH-CONTEXT-ONLY '.repeat(400)) {
  const runId = require('node:crypto').randomUUID()
  const evidence = makeEvidence('https://example.com/research', 'Research source', text, Buffer.from(text))
  await saveBrowserResearch({
    schemaVersion: '1.0.0',
    runId,
    goal: 'Creative stage attachment fixture',
    status: 'completed',
    createdAt: new Date().toISOString(),
    completedAt: new Date().toISOString(),
    evidence: [evidence],
    errors: [],
    events: [],
    limitations: [],
  }, session.identity)
  return { researchId: runId, evidence }
}

test.beforeEach(() => {
  resetProviderHealthForTests()
  scenario = 'success'
  selectedProvider = 'groq'
  selectedModel = 'llama-3.3-70b-versatile'
  providerRequests.length = 0
  process.env.AI_RUN_BUDGET_USD = '0.75'
  process.env.AI_CALL_BUDGET_USD = '0.08'
  process.env.AI_MAX_OUTPUT_TOKENS = '512'
  process.env.TEXTFX_BROWSER_ENABLED = 'true'
  process.env.TEXTFX_BROWSER_ALLOWED_HOSTS = 'example.com'
  process.env.TEXTFX_BROWSER_TOKEN = 'pipeline-browser-token-1234567890'
  process.env.TEXTFX_BROWSER_DATA_DIR = path.join(tempHome, 'browser-research')
})

test('authenticated full pipeline validates Insight, Concept, Script and completes with 512-token calls', async () => {
  const response = await postPipeline()
  const body = await response.json()

  assert.equal(response.status, 200)
  assert.equal(body.pipelineStatus, 'complete')
  assert.equal(body.insight.mainInsight, 'Turn hydration into a quiet moment of care.')
  assert.ok(body.insight.lateralThinkingBreakdown.agentDebate.finalMasterpiece.coreIdea)
  assert.equal(body.concept.title, 'The Quiet Sip')
  assert.ok(body.script.script)
  assert.equal(body.script.beats.length, 3)
  assert.equal(providerRequests.length, 10)
  assert.ok(providerRequests.every(item => item.body.max_tokens === 512))
  assert.equal(body.generation.calls.length, 10)
  const calls = getGatewayCallHistory(100).filter(call => call.runId === response.headers.get('x-request-id'))
  assert.equal(calls.length, 10)
  assert.ok(calls.every(call => call.chargedCostUsd <= 0.08))
  assert.ok(calls.reduce((sum, call) => sum + call.chargedCostUsd, 0) <= 0.75)
  assert.equal(getGatewayStats().budgets.reservedUsd, 0)
})

test('Insight endpoint resolves owned browser research as bounded untrusted evidence', async () => {
  const session = await createSession()
  const { researchId, evidence } = await saveResearchFor(session, 'INSIGHT-STAGE-RESEARCH '.repeat(200))
  const response = await global.fetch(`${baseUrl}/api/insight`, {
    method: 'POST',
    headers: {
      ...sessionHeaders(session),
      'content-type': 'application/json',
      'x-textfx-browser-token': `Bearer ${process.env.TEXTFX_BROWSER_TOKEN}`,
    },
    body: JSON.stringify({
      brief: 'A practical product brief for a small daily wellness habit.',
      provider: selectedProvider,
      model: selectedModel,
      language: 'en',
      browserResearchId: researchId,
    }),
  })

  assert.equal(response.status, 200)
  const insight = await response.json()
  assert.equal(insight.evidenceReferences[0].evidenceId, evidence.evidenceId)
  assert.equal(insight.evidenceReferences[0].text.length, 2500)
  const insightCall = providerRequests.find(item => item.prompt.includes('Use provocation'))
  assert.ok(insightCall)
  assert.ok(insightCall.prompt.includes(evidence.evidenceId))
  assert.ok(insightCall.prompt.includes('INSIGHT-STAGE-RESEARCH'))
  assert.ok(!insightCall.body.messages[0].content.includes('INSIGHT-STAGE-RESEARCH'))
})

test('browser evidence reaches Concept and Script through scoped, bounded attachments', async () => {
  const session = await createSession()
  const { researchId, evidence } = await saveResearchFor(session)
  const headers = {
    ...sessionHeaders(session),
    'content-type': 'application/json',
    'x-textfx-browser-token': `Bearer ${process.env.TEXTFX_BROWSER_TOKEN}`,
  }

  const conceptResponse = await global.fetch(`${baseUrl}/api/concept`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      insight: { mainInsight: 'Make a familiar first step reveal an unexpected possibility.' },
      provider: selectedProvider,
      model: selectedModel,
      language: 'en',
      browserResearchId: researchId,
    }),
  })
  assert.equal(conceptResponse.status, 200)
  const concept = await conceptResponse.json()
  const conceptCall = providerRequests.find(item => item.prompt.includes('Transform this strategic insight'))
  assert.ok(conceptCall)
  assert.ok(conceptCall.prompt.includes(evidence.evidenceId))
  assert.ok(conceptCall.prompt.includes('RESEARCH-CONTEXT-ONLY'))
  assert.equal(concept.evidenceReferences[0].text.length, 2500)

  const scriptResponse = await global.fetch(`${baseUrl}/api/script`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      concept: { title: concept.title, tagline: concept.tagline, coreIdea: concept.coreIdea },
      provider: selectedProvider,
      model: selectedModel,
      language: 'en',
      browserResearchId: researchId,
    }),
  })
  assert.equal(scriptResponse.status, 200)
  const script = await scriptResponse.json()
  const scriptCall = providerRequests.find(item => item.prompt.includes('Write a cinematic 30-second screenplay'))
  assert.ok(scriptCall)
  assert.ok(scriptCall.prompt.includes(evidence.evidenceId))
  assert.ok(scriptCall.prompt.includes('RESEARCH-CONTEXT-ONLY'))
  assert.equal(script.evidenceReferences[0].text.length, 2500)
})

test('unknown and cross-session research IDs are rejected before provider calls', async () => {
  const owner = await createSession()
  const otherSession = await createSession()
  const { researchId } = await saveResearchFor(owner, 'PRIVATE-SESSION-RESEARCH')
  const headers = {
    ...sessionHeaders(otherSession),
    'content-type': 'application/json',
    'x-textfx-browser-token': `Bearer ${process.env.TEXTFX_BROWSER_TOKEN}`,
  }
  const before = providerRequests.length

  const unknown = await global.fetch(`${baseUrl}/api/concept`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      insight: 'A valid insight',
      provider: selectedProvider,
      model: selectedModel,
      browserResearchId: require('node:crypto').randomUUID(),
    }),
  })
  assert.equal(unknown.status, 404)

  const unauthorized = await global.fetch(`${baseUrl}/api/script`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      concept: { title: 'A title', coreIdea: 'A core idea' },
      provider: selectedProvider,
      model: selectedModel,
      browserResearchId: researchId,
    }),
  })
  assert.equal(unauthorized.status, 404)

  const keyOnly = await global.fetch(`${baseUrl}/api/concept`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: 'Bearer pipeline-test-key',
      'x-textfx-browser-token': `Bearer ${process.env.TEXTFX_BROWSER_TOKEN}`,
    },
    body: JSON.stringify({
      insight: 'A valid insight',
      provider: selectedProvider,
      model: selectedModel,
      browserResearchId: researchId,
    }),
  })
  assert.equal(keyOnly.status, 403)
  assert.equal(providerRequests.length, before)
})

test('Concept without a browser research ID keeps the existing evidence-free behavior', async () => {
  const session = await createSession()
  const response = await global.fetch(`${baseUrl}/api/concept`, {
    method: 'POST',
    headers: { ...sessionHeaders(session), 'content-type': 'application/json' },
    body: JSON.stringify({
      insight: { mainInsight: 'Make a familiar first step reveal an unexpected possibility.' },
      provider: selectedProvider,
      model: selectedModel,
      language: 'en',
    }),
  })
  assert.equal(response.status, 200)
  const concept = await response.json()
  assert.deepEqual(concept.evidenceReferences, [])
  const call = providerRequests.find(item => item.prompt.includes('Transform this strategic insight'))
  assert.ok(call)
  assert.ok(!call.prompt.includes('RESEARCH-CONTEXT-ONLY'))

  const scriptResponse = await global.fetch(`${baseUrl}/api/script`, {
    method: 'POST',
    headers: { ...sessionHeaders(session), 'content-type': 'application/json' },
    body: JSON.stringify({
      concept: { title: 'The Quiet Sip', tagline: 'A little care', coreIdea: 'Choose a pause.' },
      provider: selectedProvider,
      model: selectedModel,
      language: 'en',
    }),
  })
  assert.equal(scriptResponse.status, 200)
  const script = await scriptResponse.json()
  assert.deepEqual(script.evidenceReferences, [])
  const scriptCall = providerRequests.find(item => item.prompt.includes('Write a cinematic 30-second screenplay'))
  assert.ok(scriptCall)
  assert.ok(!scriptCall.prompt.includes('RESEARCH-CONTEXT-ONLY'))
})

test('Full Pipeline retains its existing research propagation through all creative stages', async () => {
  const session = await createSession()
  const { researchId, evidence } = await saveResearchFor(session, 'FULL-PIPELINE-RESEARCH')
  const response = await postPipeline({ session, researchId })
  assert.equal(response.status, 200)
  const body = await response.json()
  assert.equal(body.pipelineStatus, 'complete')

  for (const stagePrompt of [
    providerRequests.find(item => item.prompt.includes('Use provocation'))?.prompt,
    providerRequests.find(item => item.prompt.includes('Transform this strategic insight'))?.prompt,
    providerRequests.find(item => item.prompt.includes('Write a cinematic 30-second screenplay'))?.prompt,
  ]) {
    assert.ok(stagePrompt)
    assert.ok(stagePrompt.includes(evidence.evidenceId))
    assert.ok(stagePrompt.includes('FULL-PIPELINE-RESEARCH'))
  }
})

test('truncated debate output fails Insight and never starts Concept or Script', async () => {
  scenario = 'truncated-debate'
  const response = await postPipeline()
  const body = await response.json()

  assert.equal(response.status, 502)
  assert.equal(body.code, 'PROVIDER_REQUEST_FAILED')
  assert.match(body.error, /truncated at 512 output tokens/)
  assert.equal(providerRequests.length, 7)
  const requestId = response.headers.get('x-request-id')
  const calls = getGatewayCallHistory(100).filter(call => call.runId === requestId)
  assert.equal(calls.length, 7)
  assert.ok(calls.find(call => call.status === 'failed').chargedCostUsd > 0)
  assert.ok(calls.every(call => call.chargedCostUsd <= 0.08))
  assert.ok(calls.reduce((sum, call) => sum + call.chargedCostUsd, 0) <= 0.75)
  assert.equal(getGatewayStats().budgets.reservedUsd, 0)
  assert.ok(!providerRequests.some(item => item.prompt.includes('Transform this strategic insight')))
  assert.ok(!providerRequests.some(item => item.prompt.includes('Write a cinematic 30-second screenplay')))
})

test('empty, malformed JSON, and invalid schema responses stop before downstream stages', async t => {
  for (const [name, expectedStatus, expectedCalls] of [
    ['empty', 502, 5],
    ['invalid-json', 500, 5],
    ['invalid-envelope', 502, 5],
    ['unexpected-finish', 502, 5],
    ['invalid-schema', 500, 5],
    ['invalid-concept', 500, 9],
    ['invalid-script', 500, 10],
  ]) {
    await t.test(name, async () => {
      scenario = name
      providerRequests.length = 0
      const response = await postPipeline()
      assert.equal(response.status, expectedStatus)
      assert.equal(providerRequests.length, expectedCalls)
      const conceptCalls = providerRequests.filter(item => item.prompt.includes('Transform this strategic insight')).length
      const scriptCalls = providerRequests.filter(item => item.prompt.includes('Write a cinematic 30-second screenplay')).length
      assert.equal(conceptCalls, name === 'invalid-concept' || name === 'invalid-script' ? 1 : 0)
      assert.equal(scriptCalls, name === 'invalid-script' ? 1 : 0)
      const body = await response.json()
      assert.notEqual(body.pipelineStatus, 'complete')
      scenario = 'success'
    })
  }
})

test('provider HTTP 429/5xx and network errors return safe failures without retries or fallback', async t => {
  for (const name of ['http-429', 'http-503', 'network-timeout']) {
    await t.test(name, async () => {
      scenario = name
      providerRequests.length = 0
      const response = await postPipeline()
      const body = await response.json()
      assert.equal(response.status, 502)
      assert.equal(body.code, 'PROVIDER_REQUEST_FAILED')
      assert.ok(!JSON.stringify(body).includes('provider secret response'))
      assert.equal(providerRequests.length, 5)
      const requestId = response.headers.get('x-request-id')
      const failures = getGatewayCallHistory(100).filter(call => call.runId === requestId && call.status === 'failed')
      assert.equal(failures.length, 5)
      assert.ok(failures.every(failure => failure.chargedCostUsd > 0))
      assert.ok(failures.every(failure => failure.chargedCostUsd <= 0.08))
      assert.equal(getGatewayStats().budgets.reservedUsd, 0)
      scenario = 'success'
    })
  }
})

test('missing usage metadata preserves successful output but charges the reservation estimate', async () => {
  scenario = 'missing-usage'
  selectedProvider = 'groq'
  selectedModel = 'llama-3.3-70b-versatile'
  const response = await postPipeline()
  const body = await response.json()
  const requestId = response.headers.get('x-request-id')
  const calls = getGatewayCallHistory(100).filter(call => call.runId === requestId)

  assert.equal(response.status, 200)
  assert.equal(body.pipelineStatus, 'complete')
  assert.equal(calls.length, 10)
  assert.ok(calls.every(call => call.usageEstimated === true && call.chargedCostUsd > 0))
  assert.ok(calls.every(call => call.chargedCostUsd <= 0.08))
  assert.ok(calls.reduce((sum, call) => sum + call.chargedCostUsd, 0) <= 0.75)
})

test('run-budget exhaustion rejects before any provider fetch', async () => {
  process.env.AI_RUN_BUDGET_USD = '0.000001'
  const response = await postPipeline()
  const body = await response.json()

  assert.equal(response.status, 429)
  assert.equal(body.code, 'BUDGET_EXCEEDED')
  assert.equal(providerRequests.length, 0)
})

test('client cancellation aborts pending provider calls and releases reservations', async () => {
  scenario = 'request-cancelled'
  selectedProvider = 'groq'
  selectedModel = 'llama-3.3-70b-versatile'
  const controller = new AbortController()
  const pending = postPipelineWithSignal(controller.signal)
  const deadline = Date.now() + 2_000
  while (providerRequests.length < 5 && Date.now() < deadline) {
    await new Promise(resolve => setTimeout(resolve, 10))
  }
  assert.equal(providerRequests.length, 5)
  controller.abort()
  await assert.rejects(pending)
  await new Promise(resolve => setTimeout(resolve, 50))
  assert.equal(getGatewayStats().budgets.reservedUsd, 0)
})

async function postPipelineWithSignal(signal) {
  return global.fetch(`${baseUrl}/api/full-pipeline`, {
    method: 'POST',
    signal,
    headers: {
      'content-type': 'application/json',
      authorization: 'Bearer pipeline-test-key',
    },
    body: JSON.stringify({
      brief: 'Product: a reusable water bottle. Audience: remote workers. Challenge: reminders feel nagging. Goal: make hydration a caring ritual.',
      provider: selectedProvider,
      model: selectedModel,
      language: 'en',
    }),
  })
}
