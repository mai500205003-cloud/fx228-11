import express, { Request, Response } from 'express'
import {
  approveAgentRun,
  deleteAgentRun,
  executeConsequentialAction,
  getAgentRun,
  getAgentRunLifecycle,
  getAgentStatus,
  IdempotencyConflictError,
  listAgentAudit,
  listAgentRuns,
  runAgent,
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
    const responseBase = {
      error: redactText(message),
      ...(runId ? { runId } : {}),
      ...(provider ? { provider } : {}),
      ...(model ? { model } : {}),
      ...(requestId ? { requestId } : {}),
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
