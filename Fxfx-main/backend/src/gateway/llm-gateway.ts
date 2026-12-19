/**
 * TextFX v5 — LLM Gateway
 * ─────────────────────────────────────────────────────
 * Single entrypoint for ALL AI provider calls.
 *
 * Features:
 *  - Groq, OpenRouter, and Gemini server-side adapters
 *  - Bounded transient retry and configured-provider fallback for automatic selection
 *  - 30 s abortable timeout per provider request
 *  - Provider health tracking (mark unhealthy after 3 consecutive failures; recover after 60 s)
 *  - Concurrency limiter (max 10 parallel LLM calls, queued)
 *  - Token accounting (provider usage with an estimate when unavailable)
 *  - Estimated cost per request (USD)
 *  - getGatewayStats() for integration with /api/metrics
 *
 * Drop-in compatible with existing `context.provider.generateCreativeText()` calls.
 */

import { createHash, randomUUID } from 'node:crypto'
import {
  assertAnyProviderConfigured,
  callProviderAdapter,
  getActiveProviderId,
  getProviderCostRates,
  getProviderStatus,
  ProviderRequestError,
  resolveProviderCandidates,
  type ProviderCandidate,
  type ProviderErrorMetadata,
  type ProviderLabel,
  type ProviderId,
  type ProviderSelection,
} from './provider-adapters'

// ─── Unified types ────────────────────────────────────────────────────────────

export interface GatewayResponse {
  text:              string
  provider:          ProviderLabel
  model:             string
  latencyMs:         number
  usage: {
    promptTokens:     number
    completionTokens: number
    totalTokens:      number
  }
  cacheHit:          boolean
  retries:           number
  estimatedCostUsd:  number
  usageEstimated?:   boolean
  requestId?:         string
  runId?:             string
  promptVersion?:     string
  deduplicated?:      boolean
}

export interface GatewayBudgetContext {
  runId: string
  requestId?: string
  promptVersion?: string
  task?: GatewayTask
  stage?: string
  operationId?: string
  operationName?: string
  executionPolicy?: GatewayExecutionPolicy
  providerId?: ProviderSelection
  model?: string
  signal?: AbortSignal
  runBudgetUsd: number
  callBudgetUsd: number
  combinedBudgetUsd?: number
}

export type GatewayExecutionPolicy = 'single-attempt'

export type GatewayTask = 'candidate-generation' | 'critique' | 'final-artifact' | 'utility'

export class GatewayBudgetExceededError extends Error {
  readonly code = 'BUDGET_EXCEEDED'
  readonly status = 429
}

interface BudgetReservation {
  runId: string
  requestId: string
  reservedUsd: number
  candidateReservedUsd: Record<string, number>
  fingerprint: string
  settled: boolean
}

interface RunBudgetState {
  limitUsd: number
  callLimitUsd: number
  combinedLimitUsd: number
  chargedUsd: number
  reservedUsd: number
  lastActivityAt: number
  reservations: Map<string, BudgetReservation>
}

export interface GatewayCallProvenance {
  requestId: string
  runId: string
  provider: ProviderLabel
  model: string
  task: GatewayTask
  stage?: string
  operationId?: string
  operationName?: string
  combinedBudgetUsd?: number
  promptVersion?: string
  status: 'succeeded' | 'failed'
  usage?: GatewayResponse['usage']
  usageEstimated?: boolean
  estimatedCostUsd?: number
  chargedCostUsd: number
  retries: number
  attemptCount?: number
  durationMs?: number
  timeoutClassified?: boolean
  failureDisposition?: 'success' | 'provider-response' | 'transport-indeterminate' | 'timeout-indeterminate' | 'cancelled-indeterminate' | 'unclassified'
  providerResponse?: { status?: number } & ProviderErrorMetadata
  recordedAt: string
}

export interface GatewayOperationMetadata {
  stage: string
  operationId: string
  operationName: string
}

export type ProviderHealthState = 'not-configured' | 'unknown' | 'healthy' | 'degraded' | 'unhealthy'

// ─── Provider health tracker ──────────────────────────────────────────────────

interface ProviderHealth {
  consecutiveFailures: number
  unhealthyUntil:      number   // epoch ms; 0 = healthy
  totalCalls:          number
  totalFailures:       number
  totalRetries:        number
  totalTimeouts:       number
  totalTokens:         number
  totalCostUsd:        number
}

const HEALTH_FAILURE_THRESHOLD = 3         // consecutive failures before marking unhealthy
const HEALTH_RECOVERY_MS       = 60_000    // 1 minute cooldown

const health = new Map<string, ProviderHealth>()

export function resetProviderHealthForTests(): void {
  health.clear()
  providerPacerState.clear()
}

function getHealth(name: string): ProviderHealth {
  if (!health.has(name)) {
    health.set(name, {
      consecutiveFailures: 0, unhealthyUntil: 0,
      totalCalls: 0, totalFailures: 0, totalRetries: 0,
      totalTimeouts: 0, totalTokens: 0, totalCostUsd: 0,
    })
  }
  return health.get(name)!
}

function markSuccess(name: string): void {
  const h = getHealth(name)
  h.consecutiveFailures = 0
  h.unhealthyUntil      = 0
}

function markFailure(name: string, isTimeout = false): void {
  const h = getHealth(name)
  h.totalFailures++
  if (isTimeout) h.totalTimeouts++
  h.consecutiveFailures++
  if (h.consecutiveFailures >= HEALTH_FAILURE_THRESHOLD) {
    h.unhealthyUntil = Date.now() + HEALTH_RECOVERY_MS
  }
}

function providerHealthState(name: string): ProviderHealthState {
  const provider = getProviderStatus().find(item => item.label === name)
  if (!provider?.configured) return 'not-configured'
  const h = health.get(name)
  if (!h || h.totalCalls === 0) return 'unknown'
  if (h.unhealthyUntil > Date.now()) return 'unhealthy'
  return h.consecutiveFailures > 0 ? 'degraded' : 'healthy'
}

export function getProviderRuntimeStatus() {
  return getProviderStatus().map(provider => ({
    ...provider,
    health: providerHealthState(provider.label),
  }))
}

function isHealthy(name: string): boolean {
  const h = getHealth(name)
  if (h.unhealthyUntil === 0) return true
  if (Date.now() >= h.unhealthyUntil) {
    // Recovery: reset and try again
    h.consecutiveFailures = 0
    h.unhealthyUntil      = 0
    return true
  }
  return false
}

export { assertAnyProviderConfigured, getProviderStatus }

// ─── Cost estimation ──────────────────────────────────────────────────────────
function estimateCost(promptTokens: number, completionTokens: number, provider: ProviderId): number {
  const rates = getProviderCostRates(provider)
  return (promptTokens / 1000) * rates.input + (completionTokens / 1000) * rates.output
}

function estimateTokens(text: string): number {
  // ~4 chars per token; fast and allocation-free
  return Math.ceil(text.length / 4)
}

// ─── Concurrency limiter ──────────────────────────────────────────────────────

const MAX_CONCURRENT = 10
let   activeCalls    = 0
const queue: Array<() => void> = []
const DEFAULT_RUN_BUDGET_USD = 10
const DEFAULT_CALL_BUDGET_USD = 0.5
const DEFAULT_COMBINED_BUDGET_USD = 16
const MAX_PROVIDER_CANDIDATES = 3
const MAX_BUDGET_RUNS = 1000
const MAX_CALLS_PER_RUN = 1000
const BUDGET_RUN_IDLE_MS = 24 * 60 * 60 * 1000
const MAX_CALL_PROVENANCE = 500
const COST_EPSILON_USD = 1e-9
const MAX_OUTPUT_TOKENS = 12288
const TASK_OUTPUT_TOKENS: Record<GatewayTask, number> = {
  utility: 4096,
  'candidate-generation': 8192,
  critique: 6144,
  'final-artifact': 12288,
}
const runBudgets = new Map<string, RunBudgetState>()
const budgetReservations = new Map<string, BudgetReservation>()
const callProvenance: GatewayCallProvenance[] = []

function readBudgetLimit(value: unknown, envName: string, fallback: number): number {
  const parsed = value === undefined ? Number(process.env[envName] || fallback) : Number(value)
  if (!Number.isFinite(parsed) || parsed <= 0) throw new Error(`${envName} must be a positive finite USD amount.`)
  return parsed
}

function getBudgetLimitStatus(envName: string, fallback: number) {
  const override = process.env[envName]
  return {
    limitUsd: readBudgetLimit(undefined, envName, fallback),
    source: override ? 'environment' as const : 'default' as const,
    environmentOverrideConfigured: Boolean(override),
  }
}

function readCombinedBudgetLimit(): number {
  const combinedLimit = Number(process.env.TEXTFX_COMBINED_RESERVATION_USD || DEFAULT_COMBINED_BUDGET_USD)
  if (!Number.isFinite(combinedLimit) || combinedLimit <= 0) {
    throw new GatewayBudgetExceededError('TEXTFX_COMBINED_RESERVATION_USD must be a positive finite USD amount.')
  }
  return combinedLimit
}

export function createGatewayBudgetContext(
  runId: string,
  overrides: {
    runBudgetUsd?: number
    callBudgetUsd?: number
    combinedBudgetUsd?: number
    promptVersion?: string
    executionPolicy?: GatewayExecutionPolicy
    providerId?: ProviderSelection
    model?: string
    signal?: AbortSignal
    stage?: string
    operationId?: string
    operationName?: string
  } = {},
): GatewayBudgetContext {
  if (!runId.trim()) throw new Error('Gateway budget context requires a run ID.')
  return {
    runId,
    promptVersion: overrides.promptVersion,
    task: 'final-artifact',
    executionPolicy: overrides.executionPolicy,
    providerId: overrides.providerId,
    model: overrides.model,
    signal: overrides.signal,
    stage: overrides.stage,
    operationId: overrides.operationId,
    operationName: overrides.operationName,
    runBudgetUsd: readBudgetLimit(overrides.runBudgetUsd, 'AI_RUN_BUDGET_USD', DEFAULT_RUN_BUDGET_USD),
    callBudgetUsd: readBudgetLimit(overrides.callBudgetUsd, 'AI_CALL_BUDGET_USD', DEFAULT_CALL_BUDGET_USD),
    combinedBudgetUsd: readBudgetLimit(overrides.combinedBudgetUsd, 'TEXTFX_COMBINED_RESERVATION_USD', DEFAULT_COMBINED_BUDGET_USD),
  }
}

export function withGatewayTask(context: unknown, task: GatewayTask, requestId = randomUUID(), operation?: GatewayOperationMetadata): GatewayBudgetContext {
  const base = context && typeof context === 'object' ? context as Partial<GatewayBudgetContext> : undefined
  return {
    runId: base?.runId || `gateway-${randomUUID()}`,
    requestId,
    promptVersion: base?.promptVersion,
    task,
    executionPolicy: base?.executionPolicy,
    providerId: base?.providerId,
    model: base?.model,
    signal: base?.signal,
    stage: operation?.stage || base?.stage,
    operationId: operation?.operationId || base?.operationId,
    operationName: operation?.operationName || base?.operationName,
    runBudgetUsd: readBudgetLimit(base?.runBudgetUsd, 'AI_RUN_BUDGET_USD', DEFAULT_RUN_BUDGET_USD),
    callBudgetUsd: readBudgetLimit(base?.callBudgetUsd, 'AI_CALL_BUDGET_USD', DEFAULT_CALL_BUDGET_USD),
    combinedBudgetUsd: readBudgetLimit(base?.combinedBudgetUsd, 'TEXTFX_COMBINED_RESERVATION_USD', DEFAULT_COMBINED_BUDGET_USD),
  }
}

export function getConfiguredGatewayBudgetLimits(): { runUsd: number; callUsd: number; combinedUsd: number } {
  return {
    runUsd: readBudgetLimit(undefined, 'AI_RUN_BUDGET_USD', DEFAULT_RUN_BUDGET_USD),
    callUsd: readBudgetLimit(undefined, 'AI_CALL_BUDGET_USD', DEFAULT_CALL_BUDGET_USD),
    combinedUsd: readBudgetLimit(undefined, 'TEXTFX_COMBINED_RESERVATION_USD', DEFAULT_COMBINED_BUDGET_USD),
  }
}

export function getModelRoutingPolicy() {
  const activeProvider = getActiveProviderId()
  return {
    version: 'provider-selection-v1',
    activeProvider,
    autoProviderOrder: activeProvider,
    providers: getProviderStatus().map(({ id, label, configured, models }) => ({ id, label, configured, models })),
    tasks: ['candidate-generation', 'critique', 'final-artifact', 'utility'] as GatewayTask[],
  }
}

function pruneBudgetRuns(): void {
  while (runBudgets.size >= MAX_BUDGET_RUNS) {
    const now = Date.now()
    const oldest = [...runBudgets.entries()].find(([, state]) =>
      now - state.lastActivityAt >= BUDGET_RUN_IDLE_MS && [...state.reservations.values()].every(item => item.settled),
    )
    if (!oldest) throw new GatewayBudgetExceededError('Gateway budget tracker is at its active-run capacity.')
    runBudgets.delete(oldest[0])
    for (const [key, reservation] of budgetReservations) if (reservation.runId === oldest[0] && reservation.settled) budgetReservations.delete(key)
  }
}

function reserveBudget(context: GatewayBudgetContext, prompt: string, systemPrompt: string, candidates: ProviderCandidate[], maxTokens: number): BudgetReservation {
  const requestId = context.requestId || randomUUID()
  const requestKey = `${context.runId}:${requestId}`
  const fingerprint = createHash('sha256').update(JSON.stringify([candidates.map(item => [item.id, item.model]), maxTokens, systemPrompt, prompt])).digest('hex')
  const existing = budgetReservations.get(requestKey)
  if (existing) {
    if (existing.fingerprint !== fingerprint) throw new GatewayBudgetExceededError('Idempotency key was already reserved for different model input.')
    if (existing.settled) throw new GatewayBudgetExceededError('Idempotency key has already completed; create a new request ID.')
    return existing
  }

  const state = runBudgets.get(context.runId)
  const combinedLimit = readBudgetLimit(context.combinedBudgetUsd, 'TEXTFX_COMBINED_RESERVATION_USD', DEFAULT_COMBINED_BUDGET_USD)
  if (state && (
    state.limitUsd !== context.runBudgetUsd ||
    state.callLimitUsd !== context.callBudgetUsd ||
    state.combinedLimitUsd !== combinedLimit
  )) {
    throw new GatewayBudgetExceededError('Budget limits cannot change during a run.')
  }
  const inputTokens = Buffer.byteLength(systemPrompt + prompt, 'utf8') + 64
  const candidateReservedUsd = Object.fromEntries(candidates.map(candidate => [
    candidate.id,
    estimateCost(inputTokens, maxTokens, candidate.id),
  ]))
  const reservedUsd = Object.values(candidateReservedUsd).reduce((sum, amount) => sum + amount, 0)
  if (reservedUsd > context.callBudgetUsd) throw new GatewayBudgetExceededError(`Estimated call reservation $${reservedUsd.toFixed(6)} exceeds the $${context.callBudgetUsd.toFixed(6)} call budget.`)
  const current = state ?? {
    limitUsd: context.runBudgetUsd,
    callLimitUsd: context.callBudgetUsd,
    combinedLimitUsd: combinedLimit,
    chargedUsd: 0,
    reservedUsd: 0,
    lastActivityAt: Date.now(),
    reservations: new Map<string, BudgetReservation>(),
  }
  if (current.reservations.size >= MAX_CALLS_PER_RUN) throw new GatewayBudgetExceededError(`Run exceeded the ${MAX_CALLS_PER_RUN}-call budget reservation limit.`)
  if (current.chargedUsd + current.reservedUsd + reservedUsd > current.limitUsd) {
    throw new GatewayBudgetExceededError(`Estimated reservation would exceed the $${current.limitUsd.toFixed(6)} run budget.`)
  }
  const combinedReservedOrCharged = [...runBudgets.values()].reduce(
    (sum, run) => sum + run.chargedUsd + run.reservedUsd,
    0,
  ) + reservedUsd
  if (combinedReservedOrCharged > combinedLimit) {
    throw new GatewayBudgetExceededError(`Estimated combined reservation would exceed the $${combinedLimit.toFixed(6)} combined gateway budget.`)
  }
  if (!state) {
    pruneBudgetRuns()
    runBudgets.set(context.runId, current)
  }
  current.lastActivityAt = Date.now()
  const reservation: BudgetReservation = { runId: context.runId, requestId, reservedUsd, candidateReservedUsd, fingerprint, settled: false }
  current.reservations.set(requestId, reservation)
  current.reservedUsd += reservedUsd
  budgetReservations.set(requestKey, reservation)
  return reservation
}

function settleBudget(reservation: BudgetReservation, chargedUsd: number): void {
  if (reservation.settled) return
  const state = runBudgets.get(reservation.runId)
  if (!state) throw new Error('Gateway budget reservation state is missing.')
  if (!Number.isFinite(chargedUsd) || chargedUsd < 0 || chargedUsd > reservation.reservedUsd + COST_EPSILON_USD) {
    throw new Error('Gateway charge exceeds its reserved estimate.')
  }
  state.reservedUsd = Math.max(0, state.reservedUsd - reservation.reservedUsd)
  state.chargedUsd += Math.min(chargedUsd, reservation.reservedUsd)
  state.lastActivityAt = Date.now()
  reservation.settled = true
}

function recordCallProvenance(item: GatewayCallProvenance): void {
  callProvenance.push(item)
  if (callProvenance.length > MAX_CALL_PROVENANCE) callProvenance.shift()
}

export function getGatewayCallHistory(limit = 100): GatewayCallProvenance[] {
  return callProvenance.slice(-Math.max(1, Math.min(MAX_CALL_PROVENANCE, Math.floor(limit)))).map(item => ({
    ...item,
    usage: item.usage ? { ...item.usage } : undefined,
    providerResponse: item.providerResponse ? { ...item.providerResponse } : undefined,
  }))
}

export function restoreGatewayRunBudgetUsage(
  runId: string,
  calls: readonly GatewayCallProvenance[],
  runBudgetUsd: number,
  callBudgetUsd: number,
  combinedBudgetUsd: number,
): void {
  if (!runId.trim()) throw new Error('Gateway budget context requires a run ID.')
  const runLimit = readBudgetLimit(runBudgetUsd, 'AI_RUN_BUDGET_USD', DEFAULT_RUN_BUDGET_USD)
  const callLimit = readBudgetLimit(callBudgetUsd, 'AI_CALL_BUDGET_USD', DEFAULT_CALL_BUDGET_USD)
  const combinedLimit = readBudgetLimit(combinedBudgetUsd, 'TEXTFX_COMBINED_RESERVATION_USD', DEFAULT_COMBINED_BUDGET_USD)
  const uniqueCalls = new Map<string, number>()
  for (const call of calls) {
    if (call.runId !== runId || !Number.isFinite(call.chargedCostUsd) || call.chargedCostUsd < 0) continue
    uniqueCalls.set(`${call.requestId}:${call.provider}:${call.model}:${call.status}`, call.chargedCostUsd)
  }
  const restoredChargedUsd = [...uniqueCalls.values()].reduce((sum, amount) => sum + amount, 0)
  const state = runBudgets.get(runId)
  if (state) {
    if (state.limitUsd !== runLimit || state.callLimitUsd !== callLimit || state.combinedLimitUsd !== combinedLimit) {
      throw new GatewayBudgetExceededError('Budget limits cannot change during a run.')
    }
    if ([...state.reservations.values()].some(reservation => !reservation.settled)) {
      throw new GatewayBudgetExceededError('Cannot restore budget usage while a request is active.')
    }
    state.chargedUsd = Math.max(state.chargedUsd, restoredChargedUsd)
    state.lastActivityAt = Date.now()
  } else {
    if (runBudgets.size >= MAX_BUDGET_RUNS) pruneBudgetRuns()
    runBudgets.set(runId, {
      limitUsd: runLimit,
      callLimitUsd: callLimit,
      combinedLimitUsd: combinedLimit,
      chargedUsd: restoredChargedUsd,
      reservedUsd: 0,
      lastActivityAt: Date.now(),
      reservations: new Map<string, BudgetReservation>(),
    })
  }
  if (restoredChargedUsd > runLimit + COST_EPSILON_USD) {
    throw new GatewayBudgetExceededError('Persisted run usage exceeds the current run budget; resume was refused.')
  }
}

function providerResponseMetadata(error: Error): GatewayCallProvenance['providerResponse'] {
  if (!(error instanceof ProviderRequestError)) return undefined
  const { code, type, retryAfter, nonRetryable, providerRequestId } = error.responseMetadata || {}
  if (error.status === undefined && code === undefined && type === undefined && retryAfter === undefined && providerRequestId === undefined) return undefined
  return {
    ...(error.status !== undefined ? { status: error.status } : {}),
    ...(code !== undefined ? { code } : {}),
    ...(type !== undefined ? { type } : {}),
    ...(retryAfter !== undefined ? { retryAfter } : {}),
    ...(nonRetryable !== undefined ? { nonRetryable } : {}),
    ...(providerRequestId !== undefined ? { providerRequestId } : {}),
  }
}

function operationMetadata(context: GatewayBudgetContext): Pick<GatewayCallProvenance, 'stage' | 'operationId' | 'operationName'> {
  return {
    ...(context.stage ? { stage: context.stage } : {}),
    ...(context.operationId ? { operationId: context.operationId } : {}),
    ...(context.operationName ? { operationName: context.operationName } : {}),
  }
}

function failureProvenance(error: Error): Pick<GatewayCallProvenance, 'attemptCount' | 'durationMs' | 'timeoutClassified' | 'failureDisposition'> {
  const providerError = error instanceof ProviderRequestError ? error : undefined
  return {
    ...(providerError ? { attemptCount: providerError.retries + 1 } : {}),
    ...(providerError?.durationMs !== undefined ? { durationMs: providerError.durationMs } : {}),
    ...(providerError ? { timeoutClassified: providerError.timeoutClassified } : {}),
    failureDisposition: providerError?.failureDisposition || 'unclassified',
  }
}

function getBudgetStats() {
  const states = [...runBudgets.values()]
  return {
    storage: 'process-local; not atomic across backend processes',
    runCount: states.length,
    activeReservations: states.reduce((sum, state) => sum + [...state.reservations.values()].filter(item => !item.settled).length, 0),
    chargedUsd: +states.reduce((sum, state) => sum + state.chargedUsd, 0).toFixed(6),
    reservedUsd: +states.reduce((sum, state) => sum + state.reservedUsd, 0).toFixed(6),
  }
}

function acquireSlot(): Promise<void> {
  return new Promise(resolve => {
    if (activeCalls < MAX_CONCURRENT) {
      activeCalls++
      resolve()
    } else {
      queue.push(resolve)
    }
  })
}

function releaseSlot(): void {
  activeCalls--
  const next = queue.shift()
  if (next) { activeCalls++; next() }
}

// ─── Gateway stats (for /api/metrics) ────────────────────────────────────────

let gatewayTotalCalls   = 0
let gatewayQueuedCalls  = 0
let gatewayCacheHits    = 0
let gatewayDedupHits    = 0
const CACHE_TTL_MS       = 60_000
const MAX_CACHE_ENTRIES  = 100

interface CachedResponse {
  response: GatewayResponse
  expiresAt: number
}

const responseCache = new Map<string, CachedResponse>()
const inflightRequests = new Map<string, Promise<GatewayResponse>>()

function makeRequestKey(
  prompt: string,
  systemPrompt: string,
  candidates: ProviderCandidate[],
  maxTokens: number,
  temperature: number,
  runId: string,
  executionPolicy?: GatewayExecutionPolicy,
): string {
  return createHash('sha256')
    .update(JSON.stringify([runId, executionPolicy || 'default', candidates.map(item => [item.id, item.model, item.task]), temperature, maxTokens, systemPrompt, prompt]))
    .digest('hex')
}

function pruneExpiredCache(now = Date.now()): void {
  for (const [key, entry] of responseCache) {
    if (entry.expiresAt <= now) responseCache.delete(key)
  }
}

export function getGatewayStats(): object {
  pruneExpiredCache()
  const providers: Record<string, object> = {}
  for (const [name, h] of health) {
    const healthState = providerHealthState(name)
    providers[name] = {
      health:              healthState,
      healthy:             healthState === 'healthy' ? true : healthState === 'unhealthy' ? false : null,
      consecutiveFailures: h.consecutiveFailures,
      totalCalls:          h.totalCalls,
      totalFailures:       h.totalFailures,
      totalRetries:        h.totalRetries,
      totalTimeouts:       h.totalTimeouts,
      totalTokens:         h.totalTokens,
      estimatedCostUsd:    +h.totalCostUsd.toFixed(6),
    }
  }
  const pacing: Record<string, object> = {}
  const nowMs = Date.now()
  for (const id of ['groq', 'openrouter', 'gemini'] as const) {
    const p = providerPacerState.get(id)
    pacing[id] = {
      maxConcurrent: providerMaxConcurrent(id),
      minIntervalMs: providerMinIntervalMs(id),
      active: p?.active ?? 0,
      queued: p?.waiters.length ?? 0,
      pacedDelays: p?.totalPacedDelays ?? 0,
      rateLimitCooldowns: p?.totalRateLimitCooldowns ?? 0,
      cooldownActive: (p?.cooldownUntil ?? 0) > nowMs,
    }
  }
  return {
    totalCalls:         gatewayTotalCalls,
    cacheHits:          gatewayCacheHits,
    cacheHitRate:       gatewayTotalCalls ? gatewayCacheHits / gatewayTotalCalls : 0,
    dedupHits:          gatewayDedupHits,
    queuedCalls:        gatewayQueuedCalls,
    activeConcurrent:   activeCalls,
    cacheSize:          responseCache.size,
    inflight:           inflightRequests.size,
    budgets:            getBudgetStats(),
    routing:            getModelRoutingPolicy(),
    providers,
    pacing,
  }
}

// ─── Provider rate control & Retry-After helpers ──────────────────────────────

const DEFAULT_CALL_TIMEOUT_MS = 30_000
const DEFAULT_GEMINI_MIN_INTERVAL_MS = 250
const DEFAULT_GEMINI_MAX_CONCURRENT = 1
const HTTP_503_RETRY_LIMIT = 2
const HTTP_503_BASE_DELAY_MS = 250
const HTTP_503_MAX_DELAY_MS = 2000
const TRANSIENT_RETRY_LIMIT = 1
const DEFAULT_429_RETRY_LIMIT = 2
const MAX_429_RETRY_LIMIT = 5
const DEFAULT_429_BASE_DELAY_MS = 250
const DEFAULT_429_MAX_DELAY_MS = 10_000

interface ProviderPacerState {
  active: number
  waiters: Array<() => void>
  lastStartedAt: number
  cooldownUntil: number
  gateTail: Promise<void>
  totalPacedDelays: number
  totalRateLimitCooldowns: number
}

const providerPacerState = new Map<ProviderId, ProviderPacerState>()

function getPacerState(providerId: ProviderId): ProviderPacerState {
  let state = providerPacerState.get(providerId)
  if (!state) {
    state = {
      active: 0,
      waiters: [],
      lastStartedAt: 0,
      cooldownUntil: 0,
      gateTail: Promise.resolve(),
      totalPacedDelays: 0,
      totalRateLimitCooldowns: 0,
    }
    providerPacerState.set(providerId, state)
  }
  return state
}

function readBoundedIntEnv(name: string, fallback: number, min: number, max: number): number {
  const raw = process.env[name]?.trim()
  if (!raw) return fallback
  const parsed = Number(raw)
  if (!Number.isSafeInteger(parsed) || parsed < min || parsed > max) {
    throw new Error(`${name} must be an integer between ${min} and ${max}.`)
  }
  return parsed
}

function providerMinIntervalMs(providerId: ProviderId): number {
  const specificKey = `AI_${providerId.toUpperCase()}_MIN_INTERVAL_MS`
  if (process.env[specificKey]?.trim()) {
    return readBoundedIntEnv(specificKey, 0, 0, 60_000)
  }
  if (process.env.AI_PROVIDER_MIN_INTERVAL_MS?.trim()) {
    return readBoundedIntEnv('AI_PROVIDER_MIN_INTERVAL_MS', 0, 0, 60_000)
  }
  return providerId === 'gemini' ? DEFAULT_GEMINI_MIN_INTERVAL_MS : 0
}

function providerMaxConcurrent(providerId: ProviderId): number {
  const specificKey = `AI_${providerId.toUpperCase()}_MAX_CONCURRENT`
  if (process.env[specificKey]?.trim()) {
    return readBoundedIntEnv(specificKey, MAX_CONCURRENT, 1, MAX_CONCURRENT)
  }
  if (process.env.AI_PROVIDER_MAX_CONCURRENT?.trim()) {
    return readBoundedIntEnv('AI_PROVIDER_MAX_CONCURRENT', MAX_CONCURRENT, 1, MAX_CONCURRENT)
  }
  return providerId === 'gemini' ? DEFAULT_GEMINI_MAX_CONCURRENT : MAX_CONCURRENT
}

function get429RetryPolicy(): { limit: number; baseDelayMs: number; maxDelayMs: number } {
  const limit = readBoundedIntEnv('AI_429_RETRY_LIMIT', DEFAULT_429_RETRY_LIMIT, 0, MAX_429_RETRY_LIMIT)
  const baseDelayMs = readBoundedIntEnv('AI_429_BASE_DELAY_MS', DEFAULT_429_BASE_DELAY_MS, 0, 30_000)
  const maxDelayMs = readBoundedIntEnv('AI_429_MAX_DELAY_MS', DEFAULT_429_MAX_DELAY_MS, baseDelayMs, 60_000)
  return { limit, baseDelayMs, maxDelayMs }
}

function parseRetryAfterMs(retryAfter: string | undefined, now = Date.now()): number | undefined {
  if (!retryAfter) return undefined
  const trimmed = retryAfter.trim()
  if (!trimmed) return undefined
  if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
    const ms = Math.round(Number(trimmed) * 1000)
    return Number.isFinite(ms) && ms >= 0 ? ms : undefined
  }
  const timestamp = Date.parse(trimmed)
  if (Number.isFinite(timestamp)) {
    return Math.max(0, timestamp - now)
  }
  return undefined
}

function recordProviderRateLimitCooldown(providerId: ProviderId, delayMs: number): void {
  if (!Number.isFinite(delayMs) || delayMs <= 0) return
  const state = getPacerState(providerId)
  const nextCooldown = Date.now() + delayMs
  if (nextCooldown > state.cooldownUntil) {
    state.cooldownUntil = nextCooldown
  }
  state.totalRateLimitCooldowns++
}

async function acquireProviderSlot(providerId: ProviderId, signal?: AbortSignal): Promise<void> {
  const maxConcurrent = providerMaxConcurrent(providerId)
  const state = getPacerState(providerId)
  if (signal?.aborted) throw new Error('Provider request cancelled.')
  if (state.active < maxConcurrent) {
    state.active++
    return
  }
  await new Promise<void>((resolve, reject) => {
    const onAbort = () => {
      const idx = state.waiters.indexOf(wake)
      if (idx >= 0) state.waiters.splice(idx, 1)
      reject(new Error('Provider request cancelled.'))
    }
    const wake = () => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }
    state.waiters.push(wake)
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

function releaseProviderSlot(providerId: ProviderId): void {
  const state = getPacerState(providerId)
  state.active = Math.max(0, state.active - 1)
  const maxConcurrent = providerMaxConcurrent(providerId)
  while (state.active < maxConcurrent && state.waiters.length > 0) {
    const next = state.waiters.shift()
    if (next) {
      state.active++
      next()
    }
  }
}

async function awaitProviderTurn(providerId: ProviderId, signal?: AbortSignal): Promise<void> {
  const state = getPacerState(providerId)
  const previousTail = state.gateTail
  let releaseTail!: () => void
  state.gateTail = new Promise<void>(resolve => { releaseTail = resolve })
  try {
    await previousTail
    if (signal?.aborted) throw new Error('Provider request cancelled.')
    const minIntervalMs = providerMinIntervalMs(providerId)
    while (true) {
      const nextIntervalAt = minIntervalMs > 0 && state.lastStartedAt > 0
        ? state.lastStartedAt + minIntervalMs
        : 0
      const targetAt = Math.max(nextIntervalAt, state.cooldownUntil)
      const waitMs = targetAt - Date.now()
      if (waitMs <= 0) break
      state.totalPacedDelays++
      await waitForRetry(waitMs, signal)
      if (signal?.aborted) throw new Error('Provider request cancelled.')
    }
    state.lastStartedAt = Date.now()
  } finally {
    releaseTail()
  }
}

async function withProviderRateGate<T>(
  providerId: ProviderId,
  signal: AbortSignal | undefined,
  fn: () => Promise<T>,
): Promise<T> {
  await acquireProviderSlot(providerId, signal)
  try {
    await awaitProviderTurn(providerId, signal)
    return await fn()
  } finally {
    releaseProviderSlot(providerId)
  }
}

function waitForRetry(delayMs: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return Promise.resolve()
  return new Promise(resolve => {
    const done = () => {
      clearTimeout(timer)
      signal?.removeEventListener('abort', done)
      resolve()
    }
    const timer = setTimeout(done, delayMs)
    signal?.addEventListener('abort', done, { once: true })
  })
}
function getCallTimeoutMs(): number {
  const parsed = Number(process.env.AI_PROVIDER_TIMEOUT_MS || DEFAULT_CALL_TIMEOUT_MS)
  if (!Number.isSafeInteger(parsed) || parsed < 1000 || parsed > 600_000) {
    throw new Error('AI_PROVIDER_TIMEOUT_MS must be an integer between 1000 and 600000.')
  }
  return parsed
}

function getOutputTokenCeiling(): number {
  const outputTokenSetting = process.env.AI_MAX_OUTPUT_TOKENS || String(MAX_OUTPUT_TOKENS)
  if (!/^[1-9]\d*$/.test(outputTokenSetting)) throw new Error(`AI_MAX_OUTPUT_TOKENS must be an integer between 1 and ${MAX_OUTPUT_TOKENS}.`)
  const outputTokenCeiling = Number(outputTokenSetting)
  if (!Number.isSafeInteger(outputTokenCeiling) || outputTokenCeiling > MAX_OUTPUT_TOKENS) {
    throw new Error(`AI_MAX_OUTPUT_TOKENS must be an integer between 1 and ${MAX_OUTPUT_TOKENS}.`)
  }
  return outputTokenCeiling
}

export function getGatewayExecutionSettings() {
  const retry429Policy = get429RetryPolicy()
  const maxRetriesPerProvider = Math.max(TRANSIENT_RETRY_LIMIT, HTTP_503_RETRY_LIMIT, retry429Policy.limit)
  const maxProviderRequestsPerCall = Math.max(
    (TRANSIENT_RETRY_LIMIT + 1) * MAX_PROVIDER_CANDIDATES,
    HTTP_503_RETRY_LIMIT + 1,
    retry429Policy.limit + 1,
  )
  const outputTokenCeiling = getOutputTokenCeiling()
  return {
    providerAttempts: {
      scope: 'per-gateway-call' as const,
      default: {
        retries: {
          transientNetworkOrTimeout: TRANSIENT_RETRY_LIMIT,
          http503: HTTP_503_RETRY_LIMIT,
          http429: retry429Policy.limit,
        },
        retrySources: {
          transientNetworkOrTimeout: 'built-in-policy' as const,
          http503: 'built-in-policy' as const,
          http429: process.env.AI_429_RETRY_LIMIT ? 'environment' as const : 'default' as const,
        },
        maxAttemptsPerProvider: maxRetriesPerProvider + 1,
        maxProviderRequestsPerGatewayCall: maxProviderRequestsPerCall,
        maximumAutoProviderCandidates: MAX_PROVIDER_CANDIDATES,
      },
      singleAttempt: {
        source: 'request-scoped' as const,
        maxProviderRequestsPerGatewayCall: 1,
        maximumProviderCandidates: 1,
        retriesEnabled: false,
      },
    },
    requestTimeout: {
      milliseconds: getCallTimeoutMs(),
      source: process.env.AI_PROVIDER_TIMEOUT_MS ? 'environment' as const : 'default' as const,
    },
    outputTokens: {
      globalCeiling: outputTokenCeiling,
      source: process.env.AI_MAX_OUTPUT_TOKENS ? 'environment' as const : 'default' as const,
      effectivePerTask: Object.fromEntries(
        Object.entries(TASK_OUTPUT_TOKENS).map(([task, taskLimit]) => [task, Math.min(outputTokenCeiling, taskLimit)]),
      ) as Record<GatewayTask, number>,
    },
    budget: {
      enforcement: 'estimated-cost-reservations' as const,
      scope: 'process-local' as const,
      providerBillingHardCap: { status: 'not-enforced-by-application' as const, observable: false as const },
      perRun: getBudgetLimitStatus('AI_RUN_BUDGET_USD', DEFAULT_RUN_BUDGET_USD),
      perCall: getBudgetLimitStatus('AI_CALL_BUDGET_USD', DEFAULT_CALL_BUDGET_USD),
      combined: getBudgetLimitStatus('TEXTFX_COMBINED_RESERVATION_USD', DEFAULT_COMBINED_BUDGET_USD),
    },
  }
}

async function callProvider(
  candidate: ProviderCandidate,
  prompt: string,
  systemPrompt: string,
  temperature: number,
  maxTokens: number,
  parentSignal?: AbortSignal,
): Promise<GatewayResponse> {
  if (parentSignal?.aborted) throw new Error('Provider request cancelled before it started.')
  const callTimeoutMs = getCallTimeoutMs()
  const startedAt = Date.now()
  const controller = new AbortController()
  const abortFromParent = () => controller.abort(parentSignal?.reason)
  parentSignal?.addEventListener('abort', abortFromParent, { once: true })
  const timer = setTimeout(() => controller.abort(new Error('Provider request timed out.')), callTimeoutMs)
  try {
    const result = await callProviderAdapter(candidate, prompt, systemPrompt, temperature, maxTokens, controller.signal)
    const maxPromptTokens = Buffer.byteLength(systemPrompt + prompt, 'utf8') + 64
    if (result.usageAvailable && (result.promptTokens > maxPromptTokens || result.completionTokens > maxTokens)) {
      throw new ProviderRequestError(candidate.label, undefined, `${candidate.label} reported token usage outside the request limits.`)
    }
    const usageAvailable = result.usageAvailable
      && result.promptTokens > 0
    const promptTokens = usageAvailable ? result.promptTokens : estimateTokens(systemPrompt + prompt)
    const completionTokens = usageAvailable ? result.completionTokens : estimateTokens(result.text)
    return {
      text: result.text,
      provider: candidate.label,
      model: result.model,
      latencyMs: result.latencyMs,
      usage: {
        promptTokens,
        completionTokens,
        totalTokens: promptTokens + completionTokens,
      },
      cacheHit: false,
      retries: 0,
      estimatedCostUsd: estimateCost(promptTokens, completionTokens, candidate.id),
      usageEstimated: !usageAvailable,
    }
  } catch (error) {
    const durationMs = Date.now() - startedAt
    if (parentSignal?.aborted) {
      const cancelled = new ProviderRequestError(candidate.label, undefined, 'Provider request cancelled.', undefined, 0, 'cancelled-indeterminate')
      cancelled.durationMs = durationMs
      throw cancelled
    }
    if (controller.signal.aborted) {
      const timeout = new ProviderRequestError(candidate.label, undefined, `${candidate.label} request timed out after ${callTimeoutMs}ms.`, undefined, 0, 'timeout-indeterminate')
      timeout.durationMs = durationMs
      timeout.timeoutClassified = true
      throw timeout
    }
    if (error instanceof ProviderRequestError) {
      error.durationMs = durationMs
      throw error
    }
    const failure = error instanceof Error
      ? new ProviderRequestError(candidate.label, undefined, `${candidate.label} transport failed.`, undefined, 0, 'transport-indeterminate')
      : new ProviderRequestError(candidate.label, undefined, `${candidate.label} request failed.`, undefined, 0, 'unclassified')
    failure.durationMs = durationMs
    throw failure
  } finally {
    clearTimeout(timer)
    parentSignal?.removeEventListener('abort', abortFromParent)
  }
}

// ─── Public API ───────────────────────────────────────────────────────────────

/**
 * Primary gateway call. Returns a full GatewayResponse with observability data.
 */
export async function callLLM(
  prompt:       string,
  systemPrompt: string,
  budgetContext?: GatewayBudgetContext,
): Promise<GatewayResponse> {
  gatewayTotalCalls++

  const context = budgetContext || createGatewayBudgetContext(`gateway-${randomUUID()}`)
  if (typeof context.runId !== 'string' || !context.runId.trim()) throw new Error('Gateway budget context requires a run ID.')
  if (context.requestId !== undefined && (typeof context.requestId !== 'string' || !context.requestId.trim())) throw new Error('Gateway request ID must be a non-empty string.')
  const runBudgetUsd = readBudgetLimit(context.runBudgetUsd, 'AI_RUN_BUDGET_USD', DEFAULT_RUN_BUDGET_USD)
  const callBudgetUsd = readBudgetLimit(context.callBudgetUsd, 'AI_CALL_BUDGET_USD', DEFAULT_CALL_BUDGET_USD)
  const task = context.task || 'final-artifact'
  if (!['candidate-generation', 'critique', 'final-artifact', 'utility'].includes(task)) throw new Error('Gateway task is not supported.')
  const outputTokenCeiling = getOutputTokenCeiling()
  const maxTokens = Math.min(outputTokenCeiling, TASK_OUTPUT_TOKENS[task])
  const temperature = Number(process.env.AI_TEMPERATURE || '0.8')
  if (!Number.isFinite(temperature) || temperature < 0 || temperature > 2) throw new Error('AI_TEMPERATURE must be between 0 and 2.')
  const allCandidates = resolveProviderCandidates(context.providerId, context.model, task)
  const singleAttempt = context.executionPolicy === 'single-attempt'
  const candidates = singleAttempt ? allCandidates.slice(0, 1) : allCandidates
  const requestId = context.requestId || randomUUID()
  const callContext = { ...context, requestId }
  const requestKey = makeRequestKey(prompt, systemPrompt, candidates, maxTokens, temperature, context.runId, context.executionPolicy)
  pruneExpiredCache()
  const cached = responseCache.get(requestKey)
  if (cached) {
    gatewayCacheHits++
    return { ...cached.response, requestId, runId: context.runId, promptVersion: context.promptVersion, cacheHit: true, latencyMs: 0 }
  }

  const inflight = inflightRequests.get(requestKey)
  if (inflight) {
    gatewayDedupHits++
    return inflight.then(response => ({ ...response, requestId, runId: context.runId, promptVersion: context.promptVersion, deduplicated: true }))
  }

  const validatedContext = { ...callContext, runBudgetUsd, callBudgetUsd }
  const reservation = reserveBudget(validatedContext, prompt, systemPrompt, candidates, maxTokens)

  const request = (async () => {
    if (activeCalls >= MAX_CONCURRENT) gatewayQueuedCalls++
    await acquireSlot()
    const failedAttempts: Array<{ candidate: ProviderCandidate; error: Error }> = []
    const attemptedCandidates = new Set<string>()
    let response: GatewayResponse | undefined
    let selectedCandidate: ProviderCandidate | undefined
    let stopAfterProviderError = false
    let lastError: Error = new Error('No configured provider could complete the request.')
    try {
      for (const candidate of candidates) {
        if (context.signal?.aborted) throw new Error('Provider request cancelled.')
        const providerHealth = getHealth(candidate.label)
        if (!isHealthy(candidate.label)) {
          lastError = new ProviderRequestError(candidate.label, undefined, `${candidate.label} is temporarily unavailable.`)
          failedAttempts.push({ candidate, error: lastError })
          continue
        }

        providerHealth.totalCalls++
        attemptedCandidates.add(candidate.id)
        const transientRetryLimit = singleAttempt ? 0 : TRANSIENT_RETRY_LIMIT
        const http503RetryLimit = singleAttempt ? 0 : HTTP_503_RETRY_LIMIT
        const retry429Policy = singleAttempt ? { ...get429RetryPolicy(), limit: 0 } : get429RetryPolicy()
        const maxAttempts = Math.max(transientRetryLimit, http503RetryLimit, retry429Policy.limit)
        for (let attempt = 0; attempt <= maxAttempts; attempt++) {
          try {
            response = await withProviderRateGate(
              candidate.id,
              context.signal,
              () => callProvider(candidate, prompt, systemPrompt, temperature, maxTokens, context.signal),
            )
            response.retries = attempt
            selectedCandidate = candidate
            const candidateReservation = reservation.candidateReservedUsd[candidate.id]
            if (response.usageEstimated) {
              response.estimatedCostUsd = candidateReservation
            } else if (response.estimatedCostUsd > candidateReservation + COST_EPSILON_USD) {
              throw new GatewayBudgetExceededError('Provider usage estimate exceeded its reservation; the result was withheld.')
            }
            markSuccess(candidate.label)
            providerHealth.totalTokens += response.usage.totalTokens
            providerHealth.totalCostUsd += response.estimatedCostUsd
            const priorFailure = failedAttempts.findIndex(item => item.candidate.id === candidate.id)
            if (priorFailure >= 0) failedAttempts.splice(priorFailure, 1)
            break
          } catch (error) {
            const failure = error instanceof Error ? error : new Error('Provider request failed.')
            const providerError = failure instanceof ProviderRequestError ? failure : undefined
            const providerStatus = providerError?.status
            const is429 = providerStatus === 429
            const is503 = providerStatus === 503
            const nonRetryableMeta = Boolean(providerError?.responseMetadata?.nonRetryable)
            const stopForStatus = is429 || is503
            const transientStatus = !nonRetryableMeta && (
              providerStatus === 402
              || stopForStatus
              || /timed out|timeout|network|abort/i.test(failure.message)
            )
            if (providerError) providerError.retries = attempt
            markFailure(candidate.label, failure.message.includes('timed out'))
            const priorAttempt = failedAttempts.findIndex(item => item.candidate.id === candidate.id)
            if (priorAttempt >= 0) failedAttempts.splice(priorAttempt, 1)
            failedAttempts.push({ candidate, error: failure })
            lastError = failure

            if (is429) {
              const callTimeoutMs = getCallTimeoutMs()
              const retryAfterMs = parseRetryAfterMs(providerError?.responseMetadata?.retryAfter)
              const delayCeilingMs = Math.min(retry429Policy.maxDelayMs, Math.max(0, callTimeoutMs - 250))
              const retryAfterSafe = retryAfterMs === undefined || retryAfterMs <= delayCeilingMs
              const canRetry429 = !nonRetryableMeta
                && !context.signal?.aborted
                && attempt < retry429Policy.limit
                && retryAfterSafe
              if (canRetry429) {
                const baseDelay = retryAfterMs !== undefined
                  ? retryAfterMs
                  : Math.min(delayCeilingMs, retry429Policy.baseDelayMs * 2 ** attempt)
                const jitterMs = baseDelay > 0 ? Math.min(25, Math.round(Math.random() * 25)) : 0
                const delayMs = retryAfterMs !== undefined
                  ? Math.min(delayCeilingMs, baseDelay + jitterMs)
                  : Math.min(delayCeilingMs, baseDelay + jitterMs)
                recordProviderRateLimitCooldown(candidate.id, delayMs)
                providerHealth.totalRetries++
                console.warn(`[GatewayRetry] ${JSON.stringify({
                  retryCount: attempt + 1,
                  maxRetries: retry429Policy.limit,
                  statusCode: providerStatus,
                  provider: candidate.label,
                  model: candidate.model,
                  requestId,
                  delayMs,
                  ...(retryAfterMs !== undefined ? { retryAfterMs } : {}),
                })}`)
                await waitForRetry(delayMs, context.signal)
                if (context.signal?.aborted) throw new Error('Provider request cancelled.')
                continue
              }
              stopAfterProviderError = true
              break
            }

            const retryable503 = is503 && !nonRetryableMeta && attempt < http503RetryLimit
            if (retryable503) {
              const delayMs = Math.min(HTTP_503_MAX_DELAY_MS, HTTP_503_BASE_DELAY_MS * 2 ** attempt)
              providerHealth.totalRetries++
              console.warn(`[GatewayRetry] ${JSON.stringify({
                retryCount: attempt + 1,
                maxRetries: http503RetryLimit,
                statusCode: providerStatus,
                provider: candidate.label,
                model: candidate.model,
                requestId,
                delayMs,
              })}`)
              await waitForRetry(delayMs, context.signal)
              if (context.signal?.aborted) throw new Error('Provider request cancelled.')
              continue
            }
            if (stopForStatus) stopAfterProviderError = true
            if (nonRetryableMeta || providerStatus === 402 || stopForStatus || attempt >= transientRetryLimit || !transientStatus) break
          }
        }
        if (response && selectedCandidate) break
        if (stopAfterProviderError) break
      }

      if (!response || !selectedCandidate) throw lastError
      response.requestId = requestId
      response.runId = context.runId
      response.promptVersion = context.promptVersion
      for (const failed of failedAttempts) {
        const chargedCostUsd = reservation.candidateReservedUsd[failed.candidate.id]
        recordCallProvenance({
          requestId, runId: context.runId, provider: failed.candidate.label, model: failed.candidate.model,
          task, promptVersion: context.promptVersion, status: 'failed', usageEstimated: true,
          chargedCostUsd, retries: failed.error instanceof ProviderRequestError ? failed.error.retries : 0,
           ...operationMetadata(context),
           ...failureProvenance(failed.error),
          providerResponse: providerResponseMetadata(failed.error),
          recordedAt: new Date().toISOString(),
        })
      }
      const failedCostUsd = failedAttempts.reduce((sum, item) => sum + reservation.candidateReservedUsd[item.candidate.id], 0)
      const successfulCostUsd = response.usageEstimated
        ? reservation.candidateReservedUsd[selectedCandidate.id]
        : response.estimatedCostUsd
      settleBudget(reservation, failedCostUsd + successfulCostUsd)
      recordCallProvenance({
        requestId, runId: context.runId, provider: selectedCandidate.label, model: response.model, task,
        promptVersion: context.promptVersion, status: 'succeeded', usage: response.usage,
        usageEstimated: response.usageEstimated,
        estimatedCostUsd: response.estimatedCostUsd, chargedCostUsd: successfulCostUsd, retries: response.retries,
         ...operationMetadata(context),
         attemptCount: response.retries + 1,
         durationMs: response.latencyMs,
         timeoutClassified: false,
         failureDisposition: 'success',
        recordedAt: new Date().toISOString(),
      })

      pruneExpiredCache()
      if (responseCache.size >= MAX_CACHE_ENTRIES) {
        const oldestKey = responseCache.keys().next().value
        if (oldestKey) responseCache.delete(oldestKey)
      }
      responseCache.set(requestKey, { response, expiresAt: Date.now() + CACHE_TTL_MS })
      return response
    } catch (error) {
      const finalError = error instanceof Error ? error : new Error('Provider request failed.')
      if (lastError instanceof ProviderRequestError && !(finalError as Error & { provider?: ProviderLabel }).provider) {
        Object.defineProperty(finalError, 'provider', { value: lastError.provider, enumerable: true, configurable: true })
        if (lastError.status !== undefined) Object.defineProperty(finalError, 'status', { value: lastError.status, enumerable: true, configurable: true })
        if (lastError.responseMetadata) Object.defineProperty(finalError, 'responseMetadata', { value: lastError.responseMetadata, enumerable: true, configurable: true })
      }
      const chargedCostUsd = [...attemptedCandidates].reduce(
        (sum, candidateId) => sum + reservation.candidateReservedUsd[candidateId],
        0,
      )
      settleBudget(reservation, chargedCostUsd)
      for (const failed of failedAttempts) {
        const failedCostUsd = reservation.candidateReservedUsd[failed.candidate.id]
        recordCallProvenance({
          requestId, runId: context.runId, provider: failed.candidate.label, model: failed.candidate.model,
          task, promptVersion: context.promptVersion, status: 'failed',
          usageEstimated: true, chargedCostUsd: failedCostUsd,
          retries: failed.error instanceof ProviderRequestError ? failed.error.retries : 0,
           ...operationMetadata(context),
           ...failureProvenance(failed.error),
          providerResponse: providerResponseMetadata(failed.error),
          recordedAt: new Date().toISOString(),
        })
      }
      if (selectedCandidate && !failedAttempts.some(item => item.candidate.id === selectedCandidate?.id)) {
        recordCallProvenance({
          requestId, runId: context.runId, provider: selectedCandidate.label, model: selectedCandidate.model,
          task, promptVersion: context.promptVersion, status: 'failed',
          usageEstimated: true,
          chargedCostUsd: reservation.candidateReservedUsd[selectedCandidate.id],
          retries: finalError instanceof ProviderRequestError ? finalError.retries : 0,
           ...operationMetadata(context),
           ...failureProvenance(finalError),
          providerResponse: providerResponseMetadata(finalError),
          recordedAt: new Date().toISOString(),
        })
      }
      throw finalError
    } finally {
      releaseSlot()
    }
  })()

  inflightRequests.set(requestKey, request)
  try {
    return await request
  } finally {
    if (inflightRequests.get(requestKey) === request) inflightRequests.delete(requestKey)
  }
}

// ─── Drop-in provider-compatible interface ────────────────────────────────────
/**
 * Compatible with the existing `context.provider.generateCreativeText(prompt, systemPrompt, _config)`
 * signature used throughout the codebase.  Pass `gateway` as `context.provider`.
 */
export const gateway = {
  generateCreativeText: async (
    prompt:       string,
    systemPrompt: string,
    config?:      unknown,
  ): Promise<GatewayResponse> => {
    const resp = await callLLM(prompt, systemPrompt, config as GatewayBudgetContext | undefined)
    return resp
  },
}

// ─── Current active provider label (for startup logs / metrics) ───────────────
export function getActiveProviderLabel(): string {
  const activeProvider = getActiveProviderId()
  const provider = getProviderStatus().find(item => item.id === activeProvider)
  return provider?.configured ? provider.label : `${provider?.label || activeProvider} (not configured)`
}
