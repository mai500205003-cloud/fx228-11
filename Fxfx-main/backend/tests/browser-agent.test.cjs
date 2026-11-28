'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const { randomUUID, createHash } = require('node:crypto')
const { EventEmitter } = require('node:events')
const https = require('node:https')
const { chromium } = require('playwright')
const express = require('express')
const policy = require('../dist/browser/browser-policy')
const service = require('../dist/browser/browser-service')
const router = require('../dist/browser/browser-route').default
const allowed = ['example.com']
const authPolicy = { enabled: true, allowedHosts: allowed, token: 'a'.repeat(40) }
const owner = 'browser-test-owner'
const dayMs = 24 * 60 * 60 * 1000

function snapshot() {
  return { schemaVersion: '1.0.0', runId: randomUUID(), goal: 'Research', status: 'completed', createdAt: new Date().toISOString(), completedAt: new Date().toISOString(),
    evidence: [service.makeEvidence('https://example.com/', 'Title', 'Source text', Buffer.from('raw'))], errors: [], events: [], limitations: [] }
}
async function tempStore(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'textfx-browser-test-'))
  const old = process.env.TEXTFX_BROWSER_DATA_DIR
  const oldRetention = process.env.TEXTFX_BROWSER_RETENTION_DAYS
  process.env.TEXTFX_BROWSER_DATA_DIR = dir
  delete process.env.TEXTFX_BROWSER_RETENTION_DAYS
  t.after(async () => {
    if (old === undefined) delete process.env.TEXTFX_BROWSER_DATA_DIR; else process.env.TEXTFX_BROWSER_DATA_DIR = old
    if (oldRetention === undefined) delete process.env.TEXTFX_BROWSER_RETENTION_DAYS; else process.env.TEXTFX_BROWSER_RETENTION_DAYS = oldRetention
    await fs.rm(dir, { recursive: true, force: true })
  })
  return dir
}

async function writeLegacySnapshot(dir, run) {
  const payload = JSON.stringify(run)
  await fs.writeFile(path.join(dir, `${run.runId}.json`), JSON.stringify({
    payload,
    sha256: createHash('sha256').update(payload).digest('hex'),
  }), { mode: 0o600 })
}

async function writeOwnedSnapshot(dir, run, ownerSessionId) {
  const payload = JSON.stringify(run)
  await fs.writeFile(path.join(dir, `${run.runId}.json`), JSON.stringify({
    payload,
    sha256: createHash('sha256').update(`${payload}\0${ownerSessionId}`).digest('hex'),
    ownerSessionId,
  }), { mode: 0o600 })
}

test('URL validation accepts exact HTTPS host and canonicalizes fragments', () => {
  assert.equal(policy.validateBrowserUrl('https://example.com/a#part', allowed).href, 'https://example.com/a')
})
test('URL policy blocks schemes, credentials, ports, IP forms, suffix tricks and query secrets', () => {
  for (const url of ['http://example.com', 'file:///etc/passwd', 'javascript:alert(1)', 'https://example.com:8443', 'https://u:p@example.com', 'https://example.com.evil.test', 'https://sub.example.com', 'https://example.com.', 'https://127.0.0.1', 'https://2130706433', 'https://[::1]', 'https://example.com/?key=secret']) {
    assert.throws(() => policy.validateBrowserUrl(url, allowed), policy.BrowserError, url)
  }
})
test('IP policy blocks private, loopback, link-local, metadata, mapped IPv6 and reserved ranges', () => {
  for (const ip of ['127.0.0.1', '0.0.0.0', '10.0.0.1', '172.16.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '224.0.0.1', '192.0.2.1', '::1', 'fc00::1', 'fe80::1', 'ff02::1', '::ffff:127.0.0.1', 'not-an-ip']) assert.equal(policy.isPublicAddress(ip), false, ip)
  assert.equal(policy.isPublicAddress('93.184.216.34'), true)
  assert.equal(policy.isPublicAddress('2606:4700:4700::1111'), true)
})
test('DNS resolution rejects mixed public/private answers', async () => {
  await assert.rejects(policy.resolvePublicHost('example.com', async () => [{ address: '93.184.216.34', family: 4 }, { address: '127.0.0.1', family: 4 }]), { code: 'ADDRESS_BLOCKED' })
})
test('DNS resolution rejects empty answers and selects a validated destination', async () => {
  await assert.rejects(policy.resolvePublicHost('example.com', async () => []), { code: 'ADDRESS_BLOCKED' })
  assert.deepEqual(await policy.resolvePublicHost('example.com', async () => [{ address: '93.184.216.34', family: 4 }]), { address: '93.184.216.34', family: 4 })
})
test('browser authorization is fail-closed and rejects short tokens and missing bearer credentials', () => {
  for (const config of [{ ...authPolicy, enabled: false }, { ...authPolicy, token: 'short' }, { ...authPolicy, allowedHosts: [] }]) assert.throws(() => policy.authorizeBrowser('Bearer anything', config), { code: 'BROWSER_DISABLED' })
  assert.throws(() => policy.authorizeBrowser(undefined, authPolicy), { code: 'UNAUTHORIZED' })
  assert.throws(() => policy.authorizeBrowser('Bearer ' + 'b'.repeat(40), authPolicy), { code: 'UNAUTHORIZED' })
  assert.doesNotThrow(() => policy.authorizeBrowser('Bearer ' + authPolicy.token, authPolicy))
})
test('request contract bounds page budget, deduplicates and rejects arbitrary actions', () => {
  assert.deepEqual(policy.parseBrowserRequest({ goal: ' Read ', urls: ['https://example.com/', 'https://example.com/#x'] }, allowed).urls, ['https://example.com/'])
  for (const input of [null, [], { goal: '', urls: [] }, { goal: 'x', urls: Array(4).fill('https://example.com') }, { goal: 'x', urls: ['https://example.com'], action: 'click' }, { goal: 'x'.repeat(1001), urls: ['https://example.com'] }]) assert.throws(() => policy.parseBrowserRequest(input, allowed), policy.BrowserError)
})
test('evidence is bounded, fingerprinted and explicitly unreviewed', () => {
  const evidence = service.makeEvidence('https://example.com/', 'A'.repeat(600), 'x'.repeat(15000), Buffer.from('body'))
  assert.equal(evidence.text.length, 12000); assert.equal(evidence.title.length, 500); assert.equal(evidence.truncated, true)
  assert.equal(evidence.reviewStatus, 'unreviewed'); assert.equal(evidence.trust, 'untrusted-web-content')
  assert.equal(evidence.contentHash, createHash('sha256').update(evidence.text).digest('hex'))
  assert.equal(evidence.responseBodyHash, createHash('sha256').update('body').digest('hex'))
})
test('run slot is reserved synchronously and released idempotently', () => {
  const release = service.reserveBrowserSlot()
  assert.throws(() => service.reserveBrowserSlot(), { code: 'BROWSER_BUSY' })
  release(); release(); const second = service.reserveBrowserSlot(); second()
})
test('snapshot restoration reuses stored data without launching Chromium or calling a model', async t => {
  await tempStore(t); const run = snapshot()
  await service.saveBrowserResearch(run, owner)
  assert.deepEqual(await service.loadBrowserResearchForSession(run.runId, owner), run)
})
test('session-scoped research reads conceal snapshots owned by another session', async t => {
  await tempStore(t)
  const run = snapshot()
  await service.saveBrowserResearch(run, 'session-owner-a')
  assert.deepEqual(await service.loadBrowserResearchForSession(run.runId, 'session-owner-a'), run)
  await assert.rejects(service.loadBrowserResearchForSession(run.runId, 'session-owner-b'), { code: 'NOT_FOUND', status: 404 })
  await assert.rejects(service.deleteBrowserResearchForSession(run.runId, 'session-owner-b'), { code: 'NOT_FOUND', status: 404 })
  assert.deepEqual(await service.loadBrowserResearchForSession(run.runId, 'session-owner-a'), run)
})
test('snapshot creation requires an owner session', async t => {
  await tempStore(t)
  await assert.rejects(service.saveBrowserResearch(snapshot()), { code: 'SESSION_REQUIRED', status: 403 })
})
test('snapshot storage refuses overwrite', async t => {
  await tempStore(t); const run = snapshot(); await service.saveBrowserResearch(run, owner)
  await assert.rejects(service.saveBrowserResearch(run, owner), { code: 'EEXIST' })
})
test('snapshot corruption is detected', async t => {
  const dir = await tempStore(t); const run = snapshot(); await service.saveBrowserResearch(run, owner)
  const file = path.join(dir, run.runId + '.json'); const envelope = JSON.parse(await fs.readFile(file, 'utf8'))
  envelope.payload += ' '; await fs.writeFile(file, JSON.stringify(envelope))
  await assert.rejects(service.loadBrowserResearchForSession(run.runId, owner), { code: 'SNAPSHOT_INVALID' })
})
test('snapshot deletion and missing IDs are handled without path traversal', async t => {
  const dir = await tempStore(t); const run = snapshot(); await service.saveBrowserResearch(run, owner)
  await service.deleteBrowserResearchForSession(run.runId, owner)
  await assert.rejects(service.loadBrowserResearchForSession(run.runId, owner), { code: 'NOT_FOUND' })
  await assert.rejects(service.loadBrowserResearchForSession('../secrets', owner), { code: 'INVALID_ID' })
  const outside = `${dir}-outside`
  await fs.writeFile(outside, 'protected')
  t.after(() => fs.rm(outside, { force: true }))
  await assert.rejects(service.deleteBrowserResearchForSession('../' + path.basename(outside), owner), { code: 'INVALID_ID' })
  assert.equal(await fs.readFile(outside, 'utf8'), 'protected')
})
test('default retention keeps a recent owned snapshot and expires old research', async t => {
  await tempStore(t)
  const fresh = snapshot()
  fresh.createdAt = new Date(Date.now() - 29 * dayMs).toISOString()
  await service.saveBrowserResearch(fresh, owner)
  assert.deepEqual(await service.loadBrowserResearchForSession(fresh.runId, owner), fresh)

  const expired = snapshot()
  expired.createdAt = '2000-01-01T00:00:00.000Z'
  await writeOwnedSnapshot(process.env.TEXTFX_BROWSER_DATA_DIR, expired, owner)
  await assert.rejects(service.loadBrowserResearchForSession(expired.runId, owner), { code: 'RESEARCH_EXPIRED', status: 410 })
  await assert.rejects(fs.access(path.join(process.env.TEXTFX_BROWSER_DATA_DIR, `${expired.runId}.json`)), { code: 'ENOENT' })
})
test('retention override is honored and constrained to 1 through 365 days', async t => {
  await tempStore(t)
  process.env.TEXTFX_BROWSER_RETENTION_DAYS = '5'
  const run = snapshot()
  run.createdAt = '2000-01-01T00:00:00.000Z'
  await writeOwnedSnapshot(process.env.TEXTFX_BROWSER_DATA_DIR, run, owner)
  await assert.rejects(service.loadBrowserResearchForSession(run.runId, owner), { code: 'RESEARCH_EXPIRED', status: 410 })

  process.env.TEXTFX_BROWSER_RETENTION_DAYS = '0'
  await assert.rejects(service.cleanupExpiredBrowserResearch(), { code: 'RETENTION_CONFIG_INVALID' })
  process.env.TEXTFX_BROWSER_RETENTION_DAYS = '366'
  await assert.rejects(service.cleanupExpiredBrowserResearch(), { code: 'RETENTION_CONFIG_INVALID' })
})
test('cleanup deletes expired snapshots idempotently and preserves recent snapshots', async t => {
  const dir = await tempStore(t)
  const expired = snapshot()
  expired.createdAt = '2000-01-01T00:00:00.000Z'
  const fresh = snapshot()
  fresh.createdAt = '2000-01-04T00:00:00.000Z'
  await writeOwnedSnapshot(dir, expired, owner)
  await writeOwnedSnapshot(dir, fresh, owner)
  const nowMs = Date.parse('2000-02-02T00:00:00.000Z')
  const first = await service.cleanupExpiredBrowserResearch(nowMs)
  assert.equal(first.deleted, 1)
  assert.equal(first.scanned, 2)
  assert.equal(await fs.readFile(path.join(dir, `${fresh.runId}.json`), 'utf8').then(() => true), true)
  const second = await service.cleanupExpiredBrowserResearch(nowMs)
  assert.equal(second.deleted, 0)
})
test('cleanup skips symlinked snapshot names without touching their targets', async t => {
  const dir = await tempStore(t)
  const outside = `${dir}-outside`
  const link = path.join(dir, `${randomUUID()}.json`)
  await fs.writeFile(outside, 'protected')
  await fs.symlink(outside, link)
  t.after(() => fs.rm(outside, { force: true }))

  const result = await service.cleanupExpiredBrowserResearch()
  assert.equal(result.scanned, 0)
  assert.equal(result.deleted, 0)
  assert.equal(await fs.readFile(outside, 'utf8'), 'protected')
  assert.equal((await fs.lstat(link)).isSymbolicLink(), true)
})
test('legacy unowned and malformed snapshots are never exposed or allowed to crash cleanup', async t => {
  const dir = await tempStore(t)
  const legacy = snapshot()
  await writeLegacySnapshot(dir, legacy)
  await assert.rejects(service.loadBrowserResearchForSession(legacy.runId, owner), { code: 'NOT_FOUND', status: 404 })

  const malformedId = randomUUID()
  await fs.writeFile(path.join(dir, `${malformedId}.json`), '{malformed')
  await assert.rejects(service.loadBrowserResearchForSession(malformedId, owner), { code: 'SNAPSHOT_INVALID' })
  const cleaned = await service.cleanupExpiredBrowserResearch()
  assert.equal(cleaned.malformedSkipped, 1)
})
test('concurrent cleanup and reads serialize without exposing an expired snapshot', async t => {
  await tempStore(t)
  const run = snapshot()
  run.createdAt = new Date(Date.now() - 40 * dayMs).toISOString()
  await service.saveBrowserResearch(run, owner)
  const [cleanup, read] = await Promise.allSettled([
    service.cleanupExpiredBrowserResearch(),
    service.loadBrowserResearchForSession(run.runId, owner),
  ])
  assert.equal(cleanup.status, 'fulfilled')
  assert.equal(read.status, 'rejected')
  assert.ok(['NOT_FOUND', 'RESEARCH_EXPIRED'].includes(read.reason.code))
})

function mockTransport(t, { status = 200, contentType = 'text/html', body = '<html><body>source</body></html>', encoding, length } = {}) {
  const oldResolve = policy.resolvePublicHost, oldRequest = https.request
  let requests = 0
  policy.resolvePublicHost = async () => ({ address: '93.184.216.34', family: 4 })
  https.request = (url, options, callback) => {
    requests++
    assert.equal(url.hostname, 'example.com'); assert.equal(options.servername, 'example.com'); assert.equal(options.agent, false)
    options.lookup('example.com', { all: true }, (error, addresses) => { assert.equal(error, null); assert.deepEqual(addresses, [{ address: '93.184.216.34', family: 4 }]) })
    options.lookup('example.com', {}, (error, address, family) => { assert.equal(address, '93.184.216.34'); assert.equal(family, 4) })
    const req = new EventEmitter(); req.setTimeout = () => {}; req.destroy = error => req.emit('error', error)
    req.end = () => process.nextTick(() => {
      const res = new EventEmitter(); let destroyed = false
      res.statusCode = status; res.headers = { 'content-type': contentType, ...(encoding ? { 'content-encoding': encoding } : {}), ...(length ? { 'content-length': String(length) } : {}) }
      res.destroy = error => { destroyed = true; if (error) res.emit('error', error) }
      callback(res)
      if (!destroyed) { res.emit('data', Buffer.from(body)); if (!destroyed) res.emit('end') }
    })
    return req
  }
  t.after(() => { policy.resolvePublicHost = oldResolve; https.request = oldRequest })
  return () => requests
}
function mockChromium(t) {
  const originalLaunch = chromium.launch
  chromium.launch = async () => {
    const page = {
      mainFrame: () => page,
      route: async (_pattern, handler) => { page.navigationHandler = handler },
      goto: async url => {
        const request = {
          isNavigationRequest: () => true,
          frame: () => page,
          method: () => 'GET',
          url: () => url,
        }
        await page.navigationHandler({
          request: () => request,
          fulfill: async () => {},
          abort: async () => {},
        })
      },
      title: async () => 'Mock research page',
      locator: selector => {
        assert.equal(selector, 'body')
        return { innerText: async () => 'Deterministic browser research evidence.' }
      },
      close: async () => {},
    }
    return {
      newContext: async () => ({
        clearPermissions: async () => {},
        newPage: async () => page,
      }),
      close: async () => {},
    }
  }
  t.after(() => { chromium.launch = originalLaunch })
}
test('pinned transport preserves TLS host and supports Node all-address lookup without re-resolving', async t => {
  const count = mockTransport(t)
  const response = await service.fetchPinnedDocument(new URL('https://example.com/'), new AbortController().signal)
  assert.match(response.body.toString(), /source/); assert.equal(count(), 1)
})
test('transport does not follow redirects', async t => {
  const count = mockTransport(t, { status: 302 })
  await assert.rejects(service.fetchPinnedDocument(new URL('https://example.com/'), new AbortController().signal), { code: 'HTTP_REJECTED' })
  assert.equal(count(), 1)
})
test('transport rejects unsupported binary content', async t => {
  mockTransport(t, { contentType: 'application/pdf' })
  await assert.rejects(service.fetchPinnedDocument(new URL('https://example.com/'), new AbortController().signal), { code: 'CONTENT_BLOCKED' })
})
test('transport rejects encoded bodies to avoid unbounded decompression', async t => {
  mockTransport(t, { encoding: 'gzip' })
  await assert.rejects(service.fetchPinnedDocument(new URL('https://example.com/'), new AbortController().signal), { code: 'CONTENT_BLOCKED' })
})
test('transport enforces declared page byte limit', async t => {
  mockTransport(t, { length: 1000001 })
  await assert.rejects(service.fetchPinnedDocument(new URL('https://example.com/'), new AbortController().signal), { code: 'PAGE_TOO_LARGE' })
})
test('transport enforces actual streamed page byte limit', async t => {
  mockTransport(t, { body: 'x'.repeat(1000001) })
  await assert.rejects(service.fetchPinnedDocument(new URL('https://example.com/'), new AbortController().signal), { code: 'PAGE_TOO_LARGE' })
})
test('transport refuses an already expired deadline', async t => {
  const count = mockTransport(t); const controller = new AbortController(); controller.abort()
  await assert.rejects(service.fetchPinnedDocument(new URL('https://example.com/'), controller.signal), { code: 'TIMEOUT' }); assert.equal(count(), 0)
})
test('HTTP browser routes protect status, read, restore and deletion with token authorization', async t => {
  await tempStore(t)
  const keys = ['TEXTFX_BROWSER_ENABLED', 'TEXTFX_BROWSER_ALLOWED_HOSTS', 'TEXTFX_BROWSER_TOKEN']
  const old = keys.map(key => process.env[key]); Object.assign(process.env, { TEXTFX_BROWSER_ENABLED: 'true', TEXTFX_BROWSER_ALLOWED_HOSTS: 'example.com', TEXTFX_BROWSER_TOKEN: authPolicy.token })
  t.after(() => keys.forEach((key, i) => old[i] === undefined ? delete process.env[key] : process.env[key] = old[i]))
  const app = express(); app.use(express.json()); app.use('/api/browser', router)
  const server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve))
  t.after(() => new Promise(resolve => server.close(resolve)))
  const origin = `http://127.0.0.1:${server.address().port}/api/browser`
  for (const [method, resource] of [['GET', '/status'], ['POST', '/research'], ['GET', '/runs/' + randomUUID()], ['DELETE', '/runs/' + randomUUID()]]) assert.equal((await fetch(origin + resource, { method })).status, 401)
  const headers = { Authorization: `Bearer ${authPolicy.token}`, 'Content-Type': 'application/json' }
  const status = await fetch(origin + '/status', { headers }); assert.equal(status.status, 200); assert.equal((await status.json()).multiTenantReady, false)
  assert.equal((await fetch(origin + '/research', { method: 'POST', headers, body: JSON.stringify({ goal: 'x', urls: ['http://localhost'] }) })).status, 400)
  const run = snapshot(); await service.saveBrowserResearch(run, 'local-single-user')
  const saved = await fetch(origin + '/runs/' + run.runId, { headers }); assert.equal(saved.status, 200); assert.deepEqual((await saved.json()).research, run)
  assert.equal((await fetch(origin + '/runs/' + run.runId, { method: 'DELETE', headers })).status, 204)
  assert.equal((await fetch(origin + '/runs/' + run.runId, { headers })).status, 404)

  mockChromium(t)
  mockTransport(t)
  const created = await fetch(origin + '/research', {
    method: 'POST',
    headers,
    body: JSON.stringify({ goal: 'Read an approved source', urls: ['https://example.com/'] }),
  })
  assert.equal(created.status, 201)
  const createdResearch = (await created.json()).research
  assert.equal(createdResearch.status, 'completed')
  assert.equal(createdResearch.evidence[0].text, 'Deterministic browser research evidence.')
  const createdRun = await fetch(origin + '/runs/' + createdResearch.runId, { headers })
  assert.equal(createdRun.status, 200)

  const expired = snapshot()
  expired.createdAt = '2000-01-01T00:00:00.000Z'
  await writeOwnedSnapshot(process.env.TEXTFX_BROWSER_DATA_DIR, expired, 'local-single-user')
  const expiredRead = await fetch(origin + '/runs/' + expired.runId, { headers })
  assert.equal(expiredRead.status, 410)
  assert.equal((await expiredRead.json()).code, 'RESEARCH_EXPIRED')
  assert.equal((await fetch(origin + '/runs/' + expired.runId, { method: 'DELETE', headers })).status, 404)
})
