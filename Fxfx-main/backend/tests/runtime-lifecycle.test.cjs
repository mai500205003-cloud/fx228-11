'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const net = require('node:net')
const os = require('node:os')
const path = require('node:path')
const { spawn } = require('node:child_process')

const backendDir = path.resolve(__dirname, '..')
const entrypoint = path.join(backendDir, 'dist', 'index.js')
const testApiKey = 'runtime-test-api-key'
const testBrowserToken = 'runtime-test-browser-token-at-least-32'

async function unusedPort() {
  const server = net.createServer()
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const { port } = server.address()
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()))
  return port
}

function startBackend({ cwd, port, host, apiKey, researchDir }) {
  const env = {
    PATH: process.env.PATH,
    HOME: cwd,
    PORT: String(port),
    CORS_ORIGIN: 'http://localhost:5000',
  }
  if (host !== undefined) env.HOST = host
  if (apiKey) env.TEXTFX_API_KEY = apiKey
  if (researchDir) {
    env.TEXTFX_BROWSER_DATA_DIR = researchDir
    env.TEXTFX_BROWSER_ENABLED = 'true'
    env.TEXTFX_BROWSER_ALLOWED_HOSTS = 'example.com'
    env.TEXTFX_BROWSER_TOKEN = testBrowserToken
  }
  const child = spawn(process.execPath, [entrypoint], { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] })
  let output = ''
  child.stdout.setEncoding('utf8').on('data', chunk => { output += chunk })
  child.stderr.setEncoding('utf8').on('data', chunk => { output += chunk })
  const closed = new Promise(resolve => child.once('close', (code, signal) => resolve({ code, signal })))
  return { child, closed, output: () => output }
}

async function waitForHealth(instance, port) {
  const url = `http://127.0.0.1:${port}/healthz`
  const deadline = Date.now() + 10_000
  let lastError
  while (Date.now() < deadline) {
    if (instance.child.exitCode !== null) {
      throw new Error(`Backend exited before becoming healthy: ${instance.output()}`)
    }
    try {
      const response = await fetch(url)
      if (response.ok) return response
      lastError = new Error(`Health endpoint returned ${response.status}`)
    } catch (error) {
      lastError = error
    }
    await new Promise(resolve => setTimeout(resolve, 50))
  }
  throw lastError || new Error('Backend did not become healthy.')
}

async function stopBackend(instance, signal) {
  const timer = setTimeout(() => instance.child.kill('SIGKILL'), 12_000)
  try {
    instance.child.kill(signal)
    return await instance.closed
  } finally {
    clearTimeout(timer)
  }
}

async function temporaryDirectory(t) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'textfx-runtime-test-'))
  t.after(() => fs.rm(directory, { recursive: true, force: true }))
  return directory
}

test('backend starts with the default bind host, serves health, and shuts down idempotently', async t => {
  const cwd = await temporaryDirectory(t)
  const port = await unusedPort()
  const instance = startBackend({ cwd, port })
  t.after(async () => {
    if (instance.child.exitCode === null) await stopBackend(instance, 'SIGTERM')
  })

  const health = await waitForHealth(instance, port)
  assert.deepEqual(await health.json().then(({ ok }) => ({ ok })), { ok: true })
  assert.match(instance.output(), /"bind":"127\.0\.0\.1"/)

  instance.child.kill('SIGTERM')
  instance.child.kill('SIGTERM')
  const exit = await instance.closed
  assert.deepEqual(exit, { code: 0, signal: null })
  assert.equal((instance.output().match(/SIGTERM — shutting down/g) || []).length, 1)
  assert.match(instance.output(), /clean exit/)
})

test('explicit host and port startup enforces auth, invalidates sessions on restart, and handles SIGINT', async t => {
  const cwd = await temporaryDirectory(t)
  const port = await unusedPort()
  const options = { cwd, port, host: '127.0.0.1', apiKey: testApiKey }
  const first = startBackend(options)
  t.after(async () => {
    if (first.child.exitCode === null) await stopBackend(first, 'SIGTERM')
  })

  await waitForHealth(first, port)
  const legacyHealth = await fetch(`http://127.0.0.1:${port}/health`)
  assert.equal(legacyHealth.status, 200)
  assert.equal((await legacyHealth.json()).status, 'ok')
  const keyStatus = await fetch(`http://127.0.0.1:${port}/api/key-status`)
  assert.equal(keyStatus.status, 200)
  assert.equal((await keyStatus.text()).includes(testApiKey), false)

  for (const route of ['/api/metrics', '/api/agent/status', '/api/saas/plans']) {
    assert.equal((await fetch(`http://127.0.0.1:${port}${route}`)).status, 401, `${route} is protected`)
    assert.equal((await fetch(`http://127.0.0.1:${port}${route}`, {
      headers: { Authorization: `Bearer ${testApiKey}` },
    })).status, 200, `${route} accepts the configured API key`)
  }
  const validAudit = await fetch(`http://127.0.0.1:${port}/api/agent/audit?limit=2`, {
    headers: { Authorization: `Bearer ${testApiKey}` },
  })
  assert.equal(validAudit.status, 200)
  assert.ok(Array.isArray((await validAudit.json()).audit))
  const invalidAudit = await fetch(`http://127.0.0.1:${port}/api/agent/audit?limit=not-a-number`, {
    headers: { Authorization: `Bearer ${testApiKey}` },
  })
  assert.equal(invalidAudit.status, 400)

  const unauthenticated = await fetch(`http://127.0.0.1:${port}/api/insight`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ brief: 'test' }),
  })
  assert.equal(unauthenticated.status, 401)

  for (const [route, body] of [
    ['/api/insight', {}],
    ['/api/concept', {}],
    ['/api/script', {}],
    ['/api/full-pipeline', {}],
  ]) {
    const invalid = await fetch(`http://127.0.0.1:${port}${route}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${testApiKey}` },
      body: JSON.stringify(body),
    })
    assert.equal(invalid.status, 400, `${route} rejects its missing required field`)
  }

  const created = await fetch(`http://127.0.0.1:${port}/api/session`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5000' },
    body: JSON.stringify({ apiKey: testApiKey }),
  })
  assert.equal(created.status, 200)
  const cookie = created.headers.get('set-cookie').split(';', 1)[0]
  assert.deepEqual(await fetch(`http://127.0.0.1:${port}/api/session`, {
    headers: { Cookie: cookie },
  }).then(response => response.json()), { authRequired: true, authenticated: true })

  const registered = await fetch(`http://127.0.0.1:${port}/api/saas/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${testApiKey}` },
    body: JSON.stringify({ companyName: 'Runtime Integration', planId: 'pro' }),
  })
  assert.equal(registered.status, 201)
  const tenant = (await registered.json()).tenant
  const usage = await fetch(`http://127.0.0.1:${port}/api/saas/usage/${tenant.tenantId}`, {
    headers: { Authorization: `Bearer ${testApiKey}` },
  })
  assert.equal(usage.status, 200)
  assert.equal(Object.hasOwn((await usage.json()).tenant, 'apiKey'), false)

  const firstExit = await stopBackend(first, 'SIGTERM')
  assert.deepEqual(firstExit, { code: 0, signal: null })
  assert.equal(first.output().includes(testApiKey), false)

  const second = startBackend(options)
  t.after(async () => {
    if (second.child.exitCode === null) await stopBackend(second, 'SIGTERM')
  })
  await waitForHealth(second, port)
  assert.deepEqual(await fetch(`http://127.0.0.1:${port}/api/session`, {
    headers: { Cookie: cookie },
  }).then(response => response.json()), { authRequired: true, authenticated: false })
  assert.deepEqual(await stopBackend(second, 'SIGINT'), { code: 0, signal: null })
})

test('browser research files survive backend restart in loopback single-user mode', async t => {
  const cwd = await temporaryDirectory(t)
  const researchDir = path.join(cwd, 'browser-research')
  await fs.mkdir(researchDir)
  const port = await unusedPort()
  const runId = require('node:crypto').randomUUID()
  const run = {
    schemaVersion: '1.0.0',
    runId,
    goal: 'Runtime persistence check',
    status: 'completed',
    createdAt: new Date().toISOString(),
    completedAt: new Date().toISOString(),
    evidence: [],
    errors: [],
    events: [],
    limitations: [],
  }
  const previousDirectory = process.env.TEXTFX_BROWSER_DATA_DIR
  process.env.TEXTFX_BROWSER_DATA_DIR = researchDir
  try {
    await require('../dist/browser/browser-service').saveBrowserResearch(run, 'local-single-user')
  } finally {
    if (previousDirectory === undefined) delete process.env.TEXTFX_BROWSER_DATA_DIR
    else process.env.TEXTFX_BROWSER_DATA_DIR = previousDirectory
  }

  const options = { cwd, port, host: '127.0.0.1', researchDir }
  const first = startBackend(options)
  await waitForHealth(first, port)
  assert.deepEqual(await stopBackend(first, 'SIGTERM'), { code: 0, signal: null })

  const second = startBackend(options)
  t.after(async () => {
    if (second.child.exitCode === null) await stopBackend(second, 'SIGTERM')
  })
  await waitForHealth(second, port)
  const restored = await fetch(`http://127.0.0.1:${port}/api/browser/runs/${runId}`, {
    headers: { Authorization: `Bearer ${testBrowserToken}` },
  })
  assert.equal(restored.status, 200)
  assert.equal((await restored.json()).research.runId, runId)
  assert.deepEqual(await stopBackend(second, 'SIGTERM'), { code: 0, signal: null })
})
