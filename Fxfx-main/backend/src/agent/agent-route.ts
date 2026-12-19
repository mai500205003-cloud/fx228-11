import express, { Request, Response } from 'express'
import {
  approveAgentRun,
  deleteAgentRun,
  executeConsequentialAction,
  AgentResumeError,
  getAgentRun,
  getAgentRunLifecycle,
  getAgentStatus,
  IdempotencyConflictError,
  listAgentAudit,
  listAgentRuns,
  runAgent,
  resumeAgentRun,
  validateAgentRunApproval,
} from './agent-service'
import type { AgentRunRequest } from './types'
import { authorizeBrowser, BrowserError } from '../browser/browser-policy'
import { getCandidateArchive } from '../modules/candidate-archive'
import { GatewayBudgetExceededError } from '../gateway/llm-gateway'
import { ProviderConfigurationError } from '../gateway/provider-adapters'
import { authorizeApproverToken, policyCheck, redactText, sanitize, validateRunId } from '../utils/security'
import { getApiSessionIdentity } from '../utils/api-session'

const router = express.Router()

router.get('/status', (_req: Request, res: Response) => {
  res.json(getAgentStatus())
})

router.get('/runs', (_req: Request, res: Response) => {
  res.json({ runs: listAgentRuns() })
})

router.get('/runs/:runId', (req: Request, res: Response) => {
  if (!validateRunId(req.params.runId)) {
    return void res.status(400).json({ error: 'Invalid runId format' })
  }
  const run = getAgentRun(req.params.runId)
  if (!run) {
    return void res.status(404).json({ error: 'run not found' })
  }
  res.json({ run })
})

router.post('/runs/:runId/resume', async (req: Request, res: Response) => {
  if (!validateRunId(req.params.runId)) {
    return void res.status(400).json({ error: 'Invalid runId format' })
  }
  const body = (req.body || {}) as AgentRunRequest
  const goal = typeof body.goal === 'string' ? body.goal.trim() : ''
  if (!goal || goal.length > 2000) return void res.status(400).json({ error: 'goal must be a non-empty string of at most 2000 characters.' })
  if (body.brief !== undefined && (typeof body.brief !== 'string' || body.brief.length > 8000)) {
    return void res.status(400).json({ error: 'brief must be a string of at most 8000 characters.' })
  }
  if (body.provider !== undefined && !['groq', 'openrouter', 'gemini', 'auto'].includes(body.provider)) {
    return void res.status(400).json({ error: 'provider must be auto, groq, openrouter, or gemini.' })
  }
  if (body.model !== undefined && (typeof body.model !== 'string' || !body.model.trim() || body.model.length > 200)) {
    return void res.status(400).json({ error: 'model must be a non-empty string of at most 200 characters.' })
  }
  if (body.executionPolicy !== undefined && body.executionPolicy !== 'single-attempt') {
    return void res.status(400).json({ error: 'executionPolicy must be single-attempt when provided.' })
  }
  if (body.archetype !== undefined && (typeof body.archetype !== 'string' || body.archetype.length > 100)) {
    return void res.status(400).json({ error: 'archetype must be a string of at most 100 characters.' })
  }
  if (body.language !== undefined && (typeof body.language !== 'string' || body.language.length > 10)) {
    return void res.status(400).json({ error: 'language must be a string code of at most 10 characters.' })
  }
  if (body.brief !== undefined) {
    const sanitizedBrief = sanitize(body.brief)
    if (!sanitizedBrief.ok) return void res.status(400).json({ error: sanitizedBrief.reason })
    const briefPolicy = policyCheck(body.brief)
    if (!briefPolicy.allowed) return void res.status(403).json({ error: `Policy blocked: ${briefPolicy.reason}` })
  }
  const sanitizedGoal = sanitize(goal)
  if (!sanitizedGoal.ok) return void res.status(400).json({ error: sanitizedGoal.reason })
  const goalPolicy = policyCheck(goal)
  if (!goalPolicy.allowed) return void res.status(403).json({ error: `Policy blocked: ${goalPolicy.reason}` })

  const tenantId = (typeof body.tenantId === 'string' && body.tenantId.trim())
    || (typeof req.header('x-tenant-id') === 'string' && req.header('x-tenant-id')!.trim())
    || undefined
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(new Error('Agent resume exceeded 30 minutes.')), 30 * 60 * 1000)
  try {
    const run = await resumeAgentRun(req.params.runId, { ...body, goal, tenantId }, controller.signal)
    res.json(run)
  } catch (error) {
    if (error instanceof AgentResumeError) {
      res.status(error.status).json({ error: redactText(error.message), code: error.code, runId: req.params.runId })
      return
    }
    res.status(500).json({ error: redactText(error instanceof Error ? error.message : 'Agent resume failed') })
  } finally {
    clearTimeout(timer)
  }
})

router.get('/runs/:runId/candidates', (req: Request, res: Response) => {
  if (!validateRunId(req.params.runId)) {
    return void res.status(400).json({ error: 'Invalid runId format' })
  }
  const candidates = getCandidateArchive(req.params.runId)
  if (!candidates.length) return void res.status(404).json({ error: 'candidate history not found' })
  res.json({ runId: req.params.runId, candidates })
})

router.get('/runs/:runId/events', (req: Request, res: Response) => {
  if (!validateRunId(req.params.runId)) {
    return void res.status(400).json({ error: 'Invalid runId format' })
  }
  const lifecycle = getAgentRunLifecycle(req.params.runId)
  if (!lifecycle) return void res.status(404).json({ error: 'run events not found' })
  res.json({ lifecycle })
})

router.get('/runs/:runId/approval', (req: Request, res: Response) => {
  if (!validateRunId(req.params.runId)) {
    return void res.status(400).json({ error: 'Invalid runId format' })
  }
  const run = getAgentRun(req.params.runId)
  if (!run) return void res.status(404).json({ error: 'run not found' })
  const policyVersion = typeof req.query.policyVersion === 'string' ? req.query.policyVersion : undefined
  const validation = validateAgentRunApproval(req.params.runId, policyVersion)
  res.json({
    runId: req.params.runId,
    approval: run.approval || null,
    approvalStatus: run.approvalStatus || 'unapproved',
    validation,
  })
})

router.post('/runs/:runId/approve', (req: Request, res: Response) => {
  if (!validateRunId(req.params.runId)) {
    return void res.status(400).json({ error: 'Invalid runId format' })
  }
  const auth = authorizeApproverToken(req)
  if (!auth.authorized) {
    return void res.status(401).json({ error: auth.reason || 'Unauthorized approver' })
  }
  const body = req.body || {}
  const approvedBy = typeof body.approvedBy === 'string' ? body.approvedBy.trim() : ''
  if (!approvedBy) {
    return void res.status(400).json({ error: 'approvedBy identity is required' })
  }
  const policyVersion = typeof body.policyVersion === 'string' && body.policyVersion.trim() ? body.policyVersion.trim() : undefined
  try {
    const approval = approveAgentRun(req.params.runId, approvedBy, policyVersion)
    res.json({ ok: true, approval })
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err)
    if (msg.includes('Run not found')) return void res.status(404).json({ error: msg })
    res.status(400).json({ error: redactText(msg) })
  }
})

router.post('/runs/:runId/execute-action', (req: Request, res: Response) => {
  if (!validateRunId(req.params.runId)) {
    return void res.status(400).json({ error: 'Invalid runId format' })
  }
  const body = req.body || {}
  const action = typeof body.action === 'string' ? body.action.trim() : ''
  if (!action) {
    return void res.status(400).json({ error: 'action is required' })
  }
  const policyVersion = typeof body.policyVersion === 'string' && body.policyVersion.trim() ? body.policyVersion.trim() : undefined
  try {
    const result = executeConsequentialAction({ runId: req.params.runId, action, policyVersion })
    res.json(result)
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err)
    if (msg.includes('Run not found')) return void res.status(404).json({ error: msg })
    if (msg.includes('No consequential-action executor is configured')) {
      return void res.status(501).json({ error: redactText(msg), code: 'CONSEQUENTIAL_ACTION_EXECUTOR_UNAVAILABLE' })
    }
    if (msg.includes('blocked') || msg.includes('approval required')) {
      return void res.status(403).json({ error: redactText(msg) })
    }
    res.status(400).json({ error: redactText(msg) })
  }
})

router.delete('/runs/:runId', (req: Request, res: Response) => {
  if (!validateRunId(req.params.runId)) {
    return void res.status(400).json({ error: 'Invalid runId format' })
  }
  const deleted = deleteAgentRun(req.params.runId)
  if (!deleted) {
    return void res.status(404).json({ error: 'run not found' })
  }
  res.status(204).end()
})

router.get('/audit', (req: Request, res: Response) => {
  const rawLimit = req.query.limit
  if (rawLimit !== undefined && (
    typeof rawLimit !== 'string' ||
    !/^\d+$/.test(rawLimit) ||
    !Number.isSafeInteger(Number(rawLimit)) ||
    Number(rawLimit) < 1 ||
    Number(rawLimit) > 50
  )) {
    return void res.status(400).json({ error: 'limit must be an integer from 1 to 50' })
  }
  const limit = rawLimit === undefined ? 20 : Number(rawLimit)
  res.json({ audit: listAgentAudit(limit) })
})

router.post('/run', async (req: Request, res: Response) => {
  const body = (req.body || {}) as AgentRunRequest
  const goal = typeof body.goal === 'string' ? body.goal.trim() : ''
  const allowedProviders = ['auto', 'groq', 'openrouter', 'gemini']
  if (body.provider !== undefined && (typeof body.provider !== 'string' || !allowedProviders.includes(body.provider))) {
    return void res.status(400).json({ error: 'provider must be auto, groq, openrouter, or gemini.' })
  }
  if (body.model !== undefined && (typeof body.model !== 'string' || !body.model.trim() || body.model.length > 200)) {
    return void res.status(400).json({ error: 'model must be a non-empty string of at most 200 characters.' })
  }
  if (body.model !== undefined && (!body.provider || body.provider === 'auto')) {
    return void res.status(400).json({ error: 'Choose a provider before selecting a specific model.' })
  }
  if (body.executionPolicy !== undefined && body.executionPolicy !== 'single-attempt') {
    return void res.status(400).json({ error: 'executionPolicy must be single-attempt when provided.' })
  }
  const headerIdempotencyKey = req.header('idempotency-key')?.trim()
  if (body.idempotencyKey !== undefined && typeof body.idempotencyKey !== 'string') return void res.status(400).json({ error: 'idempotencyKey must be a string' })
  const bodyIdempotencyKey = body.idempotencyKey?.trim()
  if (headerIdempotencyKey && bodyIdempotencyKey && headerIdempotencyKey !== bodyIdempotencyKey) return void res.status(400).json({ error: 'Conflicting idempotency keys' })

  if (!goal) {
    return void res.status(400).json({ error: 'goal is required' })
  }
  if (goal.length > 2000) {
    return void res.status(400).json({ error: 'goal exceeds maximum length of 2000 characters' })
  }

  const sanGoal = sanitize(goal)
  if (!sanGoal.ok) return void res.status(400).json({ error: sanGoal.reason })
  const polGoal = policyCheck(goal)
  if (!polGoal.allowed) return void res.status(403).json({ error: `Policy blocked: ${polGoal.reason}` })

  if (body.brief !== undefined) {
    if (typeof body.brief !== 'string') return void res.status(400).json({ error: 'brief must be a string' })
    if (body.brief.length > 8000) return void res.status(400).json({ error: 'brief exceeds maximum length of 8000 characters' })
    const sanBrief = sanitize(body.brief)
    if (!sanBrief.ok) return void res.status(400).json({ error: sanBrief.reason })
    const polBrief = policyCheck(body.brief)
    if (!polBrief.allowed) return void res.status(403).json({ error: `Policy blocked: ${polBrief.reason}` })
  }

  if (body.archetype !== undefined && (typeof body.archetype !== 'string' || body.archetype.length > 100)) {
    return void res.status(400).json({ error: 'archetype must be a string of at most 100 characters' })
  }
  if (body.language !== undefined && (typeof body.language !== 'string' || body.language.length > 10)) {
    return void res.status(400).json({ error: 'language must be a string code of at most 10 characters' })
  }

  try {
    let browserResearchOwnerSessionId: string | undefined
    if (body.browserResearchId !== undefined) {
      authorizeBrowser(req.header('x-textfx-browser-token') || req.header('authorization'))
      if (typeof body.browserResearchId !== 'string' || !body.browserResearchId.trim()) {
        throw new BrowserError('INVALID_ID', 'Research ID must be a non-empty string.')
      }
      if (body.tenantId || req.header('x-tenant-id')) throw new BrowserError('TENANT_UNSUPPORTED', 'Browser references are local single-user only.', 403)
      browserResearchOwnerSessionId = getApiSessionIdentity(req)
      if (!browserResearchOwnerSessionId) throw new BrowserError('SESSION_REQUIRED', 'An authenticated browser session is required.', 403)
    }
    const tenantId =
      (typeof body.tenantId === 'string' && body.tenantId.trim()) ||
      (typeof req.header('x-tenant-id') === 'string' && req.header('x-tenant-id')!.trim()) ||
      undefined

    const runController = new AbortController()
    const runTimer = setTimeout(() => runController.abort(new Error('Agent full-run exceeded 30 minutes.')), 30 * 60 * 1000)
    let result
    try {
      result = await runAgent({
      ...body,
      goal,
      idempotencyKey: headerIdempotencyKey || bodyIdempotencyKey,
      tenantId,
      }, browserResearchOwnerSessionId, runController.signal)
    } finally {
      clearTimeout(runTimer)
    }

    res.json(result)
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Agent failed'
    const runId = error && typeof error === 'object' && 'runId' in error && typeof (error as { runId?: unknown }).runId === 'string'
      ? (error as { runId: string }).runId
      : undefined
    const provider = error && typeof error === 'object' && 'provider' in error && typeof (error as { provider?: unknown }).provider === 'string'
      ? (error as { provider: string }).provider
      : undefined
    const model = error && typeof error === 'object' && 'model' in error && typeof (error as { model?: unknown }).model === 'string'
      ? (error as { model: string }).model
      : undefined
    const requestId = error && typeof error === 'object' && 'requestId' in error && typeof (error as { requestId?: unknown }).requestId === 'string'
      ? (error as { requestId: string }).requestId
      : undefined
    const upstreamStatus = error && typeof error === 'object' && 'upstreamStatus' in error
      && typeof (error as { upstreamStatus?: unknown }).upstreamStatus === 'number'
      && Number.isInteger((error as { upstreamStatus: number }).upstreamStatus)
      ? (error as { upstreamStatus: number }).upstreamStatus
      : undefined
    const failureDisposition = error && typeof error === 'object' && 'failureDisposition' in error
      && typeof (error as { failureDisposition?: unknown }).failureDisposition === 'string'
      ? (error as { failureDisposition: string }).failureDisposition
      : undefined
    const stage = error && typeof error === 'object' && 'stage' in error && typeof (error as { stage?: unknown }).stage === 'string'
      ? (error as { stage: string }).stage
      : undefined
    const operationId = error && typeof error === 'object' && 'operationId' in error && typeof (error as { operationId?: unknown }).operationId === 'string'
      ? (error as { operationId: string }).operationId
      : undefined
    const operationName = error && typeof error === 'object' && 'operationName' in error && typeof (error as { operationName?: unknown }).operationName === 'string'
      ? (error as { operationName: string }).operationName
      : undefined
    const attemptCount = error && typeof error === 'object' && 'attemptCount' in error
      && typeof (error as { attemptCount?: unknown }).attemptCount === 'number'
      && Number.isSafeInteger((error as { attemptCount: number }).attemptCount)
      ? (error as { attemptCount: number }).attemptCount
      : undefined
    const durationMs = error && typeof error === 'object' && 'durationMs' in error
      && typeof (error as { durationMs?: unknown }).durationMs === 'number'
      && Number.isFinite((error as { durationMs: number }).durationMs)
      ? (error as { durationMs: number }).durationMs
      : undefined
    const rawProviderResponse = error && typeof error === 'object' && 'providerResponse' in error
      && (error as { providerResponse?: unknown }).providerResponse
      && typeof (error as { providerResponse: unknown }).providerResponse === 'object'
      ? (error as { providerResponse: { status?: unknown; code?: unknown; type?: unknown; retryAfter?: unknown; nonRetryable?: unknown; providerRequestId?: unknown } }).providerResponse
      : undefined
    const providerResponse = rawProviderResponse ? {
      ...(typeof rawProviderResponse.status === 'number' && Number.isInteger(rawProviderResponse.status) ? { status: rawProviderResponse.status } : {}),
      ...(typeof rawProviderResponse.code === 'number' ||
          (typeof rawProviderResponse.code === 'string' && /^[A-Za-z0-9._-]{1,100}$/.test(rawProviderResponse.code))
        ? { code: rawProviderResponse.code }
        : {}),
      ...(typeof rawProviderResponse.type === 'string' && /^[A-Za-z0-9._-]{1,100}$/.test(rawProviderResponse.type) ? { type: rawProviderResponse.type } : {}),
      ...(typeof rawProviderResponse.retryAfter === 'string' && rawProviderResponse.retryAfter.length <= 100 ? { retryAfter: rawProviderResponse.retryAfter } : {}),
      ...(typeof rawProviderResponse.nonRetryable === 'boolean' ? { nonRetryable: rawProviderResponse.nonRetryable } : {}),
      ...(typeof rawProviderResponse.providerRequestId === 'string' && /^[A-Za-z0-9._:-]{1,128}$/.test(rawProviderResponse.providerRequestId)
        ? { providerRequestId: rawProviderResponse.providerRequestId }
        : {}),
    } : undefined
    const responseBase = {
      error: redactText(message),
      ...(runId ? { runId } : {}),
      ...(provider ? { provider } : {}),
      ...(model ? { model } : {}),
      ...(requestId ? { requestId } : {}),
      ...(upstreamStatus !== undefined ? { upstreamStatus } : {}),
      ...(stage ? { stage } : {}),
      ...(operationId ? { operationId } : {}),
      ...(operationName ? { operationName } : {}),
      ...(attemptCount !== undefined ? { attemptCount } : {}),
      ...(durationMs !== undefined ? { durationMs } : {}),
      ...(failureDisposition ? { failureDisposition } : {}),
      ...(providerResponse ? { providerResponse } : {}),
    }
    if (error instanceof GatewayBudgetExceededError || error instanceof IdempotencyConflictError) {
      res.status(error.status).json({ ...responseBase, code: error.code })
      return
    }
    if (error instanceof ProviderConfigurationError) {
      res.status(error.status).json({ ...responseBase, code: error.code })
      return
    }
    res.status(error instanceof BrowserError ? error.status : 500).json(responseBase)
  }
})

export default router
