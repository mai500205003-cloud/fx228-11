import { GoogleGenAI } from '@google/genai'

export type ProviderId = 'groq' | 'openrouter' | 'gemini'
export type ProviderSelection = ProviderId | 'auto'
export type ProviderLabel = 'Groq' | 'OpenRouter' | 'Gemini'

export interface ProviderCandidate {
  id: ProviderId
  label: ProviderLabel
  apiKey: string
  model: string
  task: string
}

export class ProviderConfigurationError extends Error {
  readonly code = 'PROVIDER_NOT_CONFIGURED'
  readonly status = 503
}

export interface ProviderModelStatus {
  id: ProviderId
  label: ProviderLabel
  configured: boolean
  models: string[]
}

export interface AdapterResult {
  text: string
  model: string
  latencyMs: number
  promptTokens: number
  completionTokens: number
  usageAvailable: boolean
}

export interface ProviderErrorMetadata {
  code?: string | number
  type?: string
  retryAfter?: string
  nonRetryable?: boolean
  providerRequestId?: string
}

const PROVIDERS: Record<ProviderId, { label: ProviderLabel; endpoint?: string }> = {
  groq: { label: 'Groq', endpoint: 'https://api.groq.com/openai/v1/chat/completions' },
  openrouter: { label: 'OpenRouter', endpoint: 'https://openrouter.ai/api/v1/chat/completions' },
  gemini: { label: 'Gemini' },
}
const DEFAULT_PROVIDER: ProviderId = 'groq'
const DEFAULT_GROQ_MODEL = 'openai/gpt-oss-120b'
const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite'
const TASK_SUFFIX: Record<string, string> = {
  'candidate-generation': 'CANDIDATE_GENERATION',
  critique: 'CRITIQUE',
  'final-artifact': 'FINAL_ARTIFACT',
  utility: 'UTILITY',
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function usableSecret(value: string | undefined): value is string {
  const secret = value?.trim()
  return !!secret && !/^(replace_me|your_|<)/i.test(secret)
}

function activeProvider(): ProviderId {
  const configured = process.env.AI_PROVIDER?.trim() || DEFAULT_PROVIDER
  if (configured !== 'groq' && configured !== 'openrouter' && configured !== 'gemini') {
    throw new ProviderConfigurationError('AI_PROVIDER must be set to groq, openrouter, or gemini.')
  }
  return configured
}

function modelList(provider: ProviderId): string[] {
  if (provider === 'openrouter') {
    const model = process.env.OPENROUTER_MODEL?.trim()
    return model ? [model] : []
  }
  if (provider === 'gemini') {
    return [process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL]
  }
  const allowed = (process.env.GROQ_MODELS || '')
    .split(',')
    .map(model => model.trim())
    .filter(Boolean)
  if (allowed.length) return [...new Set(allowed)]

  const defaults = [
    process.env.GROQ_MODEL?.trim(),
    ...Object.values(TASK_SUFFIX).map(suffix => process.env[`GROQ_MODEL_${suffix}`]?.trim()),
    DEFAULT_GROQ_MODEL,
  ]
  return [...new Set(defaults.filter((model): model is string => !!model))]
}

function modelForTask(provider: ProviderId, task: string): string | undefined {
  if (provider === 'openrouter') return process.env.OPENROUTER_MODEL?.trim()
  if (provider === 'gemini') return process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL
  const suffix = TASK_SUFFIX[task]
  return (suffix ? process.env[`GROQ_MODEL_${suffix}`]?.trim() : undefined)
    || process.env.GROQ_MODEL?.trim()
    || DEFAULT_GROQ_MODEL
}

export function getProviderStatus(): ProviderModelStatus[] {
  return (Object.keys(PROVIDERS) as ProviderId[]).map(id => ({
    id,
    label: PROVIDERS[id].label,
    configured: usableSecret(
      id === 'groq' ? process.env.GROQ_API_KEY
        : id === 'openrouter' ? process.env.OPENROUTER_API_KEY
          : process.env.GEMINI_API_KEY,
    )
      && modelList(id).length > 0,
    models: modelList(id),
  }))
}

export function resolveProviderCandidates(
  selection: ProviderSelection | undefined,
  requestedModel: string | undefined,
  task: string,
): ProviderCandidate[] {
  const requested = selection || 'auto'
  if (requested !== 'auto' && requested !== 'groq' && requested !== 'openrouter' && requested !== 'gemini') {
    throw new ProviderConfigurationError(`Unsupported provider: ${String(requested)}. Select Groq, OpenRouter, Gemini, or auto.`)
  }
  if (requestedModel !== undefined && (typeof requestedModel !== 'string' || !requestedModel.trim() || requestedModel.length > 200)) {
    throw new Error('Model must be a non-empty string of at most 200 characters.')
  }
  const configuredProvider = process.env.AI_PROVIDER?.trim()
  const provider = configuredProvider ? activeProvider() : requested === 'auto' ? DEFAULT_PROVIDER : requested
  if (!configuredProvider && requestedModel !== undefined && requested === 'auto') {
    throw new ProviderConfigurationError('Choose Groq before selecting a specific model.')
  }

  const apiKey = (
    provider === 'groq' ? process.env.GROQ_API_KEY
      : provider === 'openrouter' ? process.env.OPENROUTER_API_KEY
        : process.env.GEMINI_API_KEY
  )?.trim()
  if (!usableSecret(apiKey)) {
    const keyName = provider === 'groq' ? 'GROQ_API_KEY'
      : provider === 'openrouter' ? 'OPENROUTER_API_KEY' : 'GEMINI_API_KEY'
    throw new ProviderConfigurationError(`${PROVIDERS[provider].label} is not configured. Set ${keyName} in the server environment.`)
  }

  const model = (configuredProvider ? modelForTask(provider, task) : requestedModel || modelForTask(provider, task))
  if (!model) {
    if (provider === 'openrouter') {
      throw new ProviderConfigurationError('OPENROUTER_MODEL must be set when AI_PROVIDER=openrouter.')
    }
    throw new ProviderConfigurationError(`A model must be configured when AI_PROVIDER=${provider}.`)
  }
  if (!modelList(provider).includes(model)) {
    throw new ProviderConfigurationError(`Model "${model}" is not enabled for ${PROVIDERS[provider].label}.`)
  }
  const primary = { id: provider, label: PROVIDERS[provider].label, apiKey, model, task }
  if (requested !== 'auto') return [primary]

  const candidates: ProviderCandidate[] = [primary]
  const fallbackOrder: ProviderId[] = provider === 'groq'
    ? ['openrouter', 'gemini']
    : provider === 'openrouter'
      ? ['groq', 'gemini']
      : ['groq', 'openrouter']
  for (const fallbackId of fallbackOrder) {
    const fallbackKey = (
      fallbackId === 'groq' ? process.env.GROQ_API_KEY
        : fallbackId === 'openrouter' ? process.env.OPENROUTER_API_KEY
          : process.env.GEMINI_API_KEY
    )?.trim()
    const fallbackModel = modelForTask(fallbackId, task)
    if (usableSecret(fallbackKey) && fallbackModel && modelList(fallbackId).includes(fallbackModel)) {
      candidates.push({
        id: fallbackId,
        label: PROVIDERS[fallbackId].label,
        apiKey: fallbackKey,
        model: fallbackModel,
        task,
      })
    }
  }
  return candidates
}

export function assertAnyProviderConfigured(): void {
  const provider = activeProvider()
  const keyName = provider === 'groq' ? 'GROQ_API_KEY'
    : provider === 'openrouter' ? 'OPENROUTER_API_KEY' : 'GEMINI_API_KEY'
  const apiKey = provider === 'groq' ? process.env.GROQ_API_KEY
    : provider === 'openrouter' ? process.env.OPENROUTER_API_KEY : process.env.GEMINI_API_KEY
  if (!usableSecret(apiKey)) {
    throw new ProviderConfigurationError(`${PROVIDERS[provider].label} is not configured. Set ${keyName} in the server environment.`)
  }
  if (provider === 'openrouter' && !process.env.OPENROUTER_MODEL?.trim()) {
    throw new ProviderConfigurationError('OPENROUTER_MODEL must be set when AI_PROVIDER=openrouter.')
  }
}

export function getProviderCostRates(provider = activeProvider()): { input: number; output: number } {
  const prefix = provider === 'groq' ? 'GROQ' : provider === 'openrouter' ? 'OPENROUTER' : 'GEMINI'
  const input = Number(process.env[`${prefix}_INPUT_COST_USD_PER_1K`] || '0.00059')
  const output = Number(process.env[`${prefix}_OUTPUT_COST_USD_PER_1K`] || '0.00079')
  if (!Number.isFinite(input) || input <= 0 || !Number.isFinite(output) || output <= 0) {
    throw new Error(`${prefix} input/output cost estimates must be positive finite USD amounts.`)
  }
  return { input, output }
}

export class ProviderRequestError extends Error {
  durationMs?: number
  timeoutClassified = false
  readonly failureDisposition: 'provider-response' | 'transport-indeterminate' | 'timeout-indeterminate' | 'cancelled-indeterminate' | 'unclassified'

  constructor(
    readonly provider: ProviderLabel,
    readonly status?: number,
    message = `${provider} request failed${status ? ` (HTTP ${status})` : ''}.`,
    readonly responseMetadata?: ProviderErrorMetadata,
    public retries = 0,
    failureDisposition?: ProviderRequestError['failureDisposition'],
  ) {
    super(message)
    this.name = 'ProviderRequestError'
    this.failureDisposition = failureDisposition || (status === undefined ? 'unclassified' : 'provider-response')
  }
}

const NON_RETRYABLE_ERROR_MARKER = /insufficient_quota|billing_hard_limit|quota_exceeded|daily_limit|account_deactivated|invalid_api_key|permission_denied|billing_not_active|api_key_invalid/i

function isNonRetryableErrorMetadata(code: unknown, type: unknown): boolean {
  return (typeof code === 'string' && NON_RETRYABLE_ERROR_MARKER.test(code))
    || (typeof type === 'string' && NON_RETRYABLE_ERROR_MARKER.test(type))
}

function parseGoogleRetryDelayToSecondsString(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  const secMatch = trimmed.match(/^(\d+(?:\.\d+)?)s$/i)
  if (secMatch) return secMatch[1]
  const msMatch = trimmed.match(/^(\d+(?:\.\d+)?)ms$/i)
  if (msMatch) return String(Math.max(0.001, Number(msMatch[1]) / 1000))
  return undefined
}

function extractGeminiSafeMetadata(error: unknown, retryAfterHeader?: string): ProviderErrorMetadata | undefined {
  let code: string | number | undefined
  let type: string | undefined
  let retryAfter = retryAfterHeader && retryAfterHeader.length <= 100 ? retryAfterHeader : undefined
  let providerRequestId: string | undefined
  let nonRetryable = false

  if (error && typeof error === 'object' && 'headers' in error) {
    const rawHeaders = (error as { headers?: unknown }).headers
    if (rawHeaders && typeof (rawHeaders as Headers).get === 'function') {
      if (!retryAfter) {
        const value = (rawHeaders as Headers).get('retry-after')?.trim()
        if (value && value.length <= 100) retryAfter = value
      }
      for (const headerName of ['x-goog-request-id', 'x-request-id', 'request-id']) {
        const value = (rawHeaders as Headers).get(headerName)?.trim()
        if (value && /^[A-Za-z0-9._:-]{1,128}$/.test(value)) {
          providerRequestId = value
          break
        }
      }
    }
  }

  const message = error && typeof error === 'object' && 'message' in error && typeof error.message === 'string'
    ? error.message
    : ''
  const jsonStart = message.indexOf('{')
  if (jsonStart >= 0 && message.length - jsonStart <= 8192) {
    try {
      const parsed: unknown = JSON.parse(message.slice(jsonStart))
      if (isRecord(parsed) && isRecord(parsed.error)) {
        const err = parsed.error
        if (typeof err.code === 'number' && Number.isSafeInteger(err.code)) code = err.code
        else if (typeof err.code === 'string' && /^[a-zA-Z0-9_.-]{1,100}$/.test(err.code)) code = err.code
        if (typeof err.status === 'string' && /^[a-zA-Z0-9_.-]{1,100}$/.test(err.status)) type = err.status
        if (isNonRetryableErrorMetadata(code, type)) nonRetryable = true
        if (Array.isArray(err.details)) {
          for (const detail of err.details) {
            if (!isRecord(detail)) continue
            if (!retryAfter && typeof detail.retryDelay === 'string') {
              retryAfter = parseGoogleRetryDelayToSecondsString(detail.retryDelay)
            }
            const reason = typeof detail.reason === 'string' ? detail.reason : undefined
            if (reason && isNonRetryableErrorMetadata(reason, reason)) nonRetryable = true
          }
        }
      }
    } catch {
      // Ignore unparseable body snippets; never expose raw upstream messages.
    }
  }

  if (code === undefined && type === undefined && !retryAfter && !nonRetryable && !providerRequestId) return undefined
  return {
    ...(code !== undefined ? { code } : {}),
    ...(type !== undefined ? { type } : {}),
    ...(retryAfter ? { retryAfter } : {}),
    ...(nonRetryable ? { nonRetryable } : {}),
    ...(providerRequestId ? { providerRequestId } : {}),
  }
}

function validTokenCount(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : undefined
}

export async function readProviderErrorMetadata(response: Response): Promise<ProviderErrorMetadata | undefined> {
  const reader = response.body?.getReader()
  if (!reader) return undefined

  const chunks: Uint8Array[] = []
  let bytesRead = 0
  try {
    while (bytesRead < 4096) {
      const { done, value } = await reader.read()
      if (done) break
      const chunk = value.subarray(0, 4096 - bytesRead)
      chunks.push(chunk)
      bytesRead += chunk.length
      if (chunk.length < value.length) break
    }
  } catch {
    return undefined
  } finally {
    await reader.cancel().catch(() => {})
  }

  try {
    const payload: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    if (!isRecord(payload) || !isRecord(payload.error)) return undefined
    const error = payload.error
    const code = typeof error.code === 'number' && Number.isSafeInteger(error.code)
      ? error.code
      : typeof error.code === 'string' && /^[a-zA-Z0-9_.-]{1,100}$/.test(error.code)
        ? error.code
        : undefined
    const type = typeof error.type === 'string' && /^[a-zA-Z0-9_.-]{1,100}$/.test(error.type)
      ? error.type
      : undefined
    const providerRequestId = ['x-request-id', 'request-id']
      .map(name => response.headers.get(name)?.trim())
      .find(value => value && /^[A-Za-z0-9._:-]{1,128}$/.test(value))
    return code === undefined && type === undefined && !providerRequestId
      ? undefined
      : { code, type, ...(providerRequestId ? { providerRequestId } : {}) }
  } catch {
    return undefined
  }
}

async function callOpenAICompatible(
  candidate: ProviderCandidate,
  prompt: string,
  systemPrompt: string,
  temperature: number,
  maxTokens: number,
  signal: AbortSignal,
): Promise<AdapterResult> {
  const endpoint = PROVIDERS[candidate.id].endpoint
  if (!endpoint) throw new ProviderRequestError(candidate.label, undefined, 'Provider adapter configuration is invalid.')
  const startedAt = Date.now()
  let response: Response
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${candidate.apiKey}`,
        'Content-Type': 'application/json',
      },
      signal,
      body: JSON.stringify({
        model: candidate.model,
        messages: [{ role: 'system', content: systemPrompt }, { role: 'user', content: prompt }],
        temperature,
        max_tokens: maxTokens,
        response_format: { type: 'json_object' },
      }),
    })
  } catch (error) {
    if (signal.aborted) throw error
    throw new ProviderRequestError(candidate.label, undefined, `${candidate.label} transport failed.`, undefined, 0, 'transport-indeterminate')
  }

  if (!response.ok) {
    const responseMetadata = await readProviderErrorMetadata(response)
    const retryAfter = response.headers.get('retry-after')?.trim()
    const nonRetryable = responseMetadata ? isNonRetryableErrorMetadata(responseMetadata.code, responseMetadata.type) : false
    const metadata = responseMetadata || retryAfter || nonRetryable
      ? {
        ...responseMetadata,
        ...(retryAfter && retryAfter.length <= 100 ? { retryAfter } : {}),
        ...(nonRetryable ? { nonRetryable: true } : {}),
      }
      : undefined
    throw new ProviderRequestError(candidate.label, response.status, undefined, metadata)
  }

  let payload: unknown
  try {
    payload = await response.json()
  } catch {
    throw new ProviderRequestError(candidate.label, response.status, `${candidate.label} returned invalid JSON.`)
  }
  if (!isRecord(payload)) {
    throw new ProviderRequestError(candidate.label, response.status, `${candidate.label} returned an invalid response.`)
  }

  const choices = Array.isArray(payload.choices) ? payload.choices : []
  const choice = isRecord(choices[0]) ? choices[0] : undefined
  const message = choice && isRecord(choice.message) ? choice.message : undefined
  const text = message?.content
  const finishReason = choice?.finish_reason
  if (finishReason !== 'stop') {
    if (finishReason === 'length') {
      throw new ProviderRequestError(candidate.label, response.status, `${candidate.label} response was truncated at ${maxTokens} output tokens.`)
    }
    const reason = typeof finishReason === 'string' && finishReason ? finishReason : 'unknown'
    throw new ProviderRequestError(candidate.label, response.status, `${candidate.label} response was incomplete (finish reason: ${reason}).`)
  }
  if (typeof text !== 'string' || !text.trim()) {
    throw new ProviderRequestError(candidate.label, response.status, `${candidate.label} returned no text.`)
  }
  if (typeof payload.model !== 'string' || !payload.model.trim()) {
    throw new ProviderRequestError(candidate.label, response.status, `${candidate.label} response omitted the model name.`)
  }

  const usage = isRecord(payload.usage) ? payload.usage : {}
  const promptTokens = validTokenCount(usage.prompt_tokens)
  const completionTokens = validTokenCount(usage.completion_tokens)
  return {
    text,
    model: payload.model,
    latencyMs: Date.now() - startedAt,
    promptTokens: promptTokens ?? 0,
    completionTokens: completionTokens ?? 0,
    usageAvailable: promptTokens !== undefined && completionTokens !== undefined,
  }
}

async function callGemini(
  candidate: ProviderCandidate,
  prompt: string,
  systemPrompt: string,
  temperature: number,
  maxTokens: number,
  signal: AbortSignal,
): Promise<AdapterResult> {
  const startedAt = Date.now()
  const client = new GoogleGenAI({ apiKey: candidate.apiKey })
  let capturedRetryAfter: string | undefined
  const apiClient = (client as unknown as {
    apiClient?: { apiCall?: (url: string, init: RequestInit) => Promise<Response> }
  }).apiClient
  if (apiClient && typeof apiClient.apiCall === 'function') {
    const originalApiCall = apiClient.apiCall.bind(apiClient)
    apiClient.apiCall = async (url: string, init: RequestInit) => {
      const res = await originalApiCall(url, init)
      if (!res.ok) {
        const value = res.headers.get('retry-after')?.trim()
        if (value && value.length <= 100) capturedRetryAfter = value
      }
      return res
    }
  }
  let response
  try {
    response = await client.models.generateContent({
      model: candidate.model,
      contents: prompt,
      config: {
        systemInstruction: systemPrompt,
        temperature,
        maxOutputTokens: maxTokens,
        responseMimeType: 'application/json',
        abortSignal: signal,
        httpOptions: { retryOptions: { attempts: 1 } },
      },
    })
  } catch (error) {
    if (signal.aborted) throw error
    const status = error && typeof error === 'object' && 'status' in error
      && typeof error.status === 'number' && Number.isInteger(error.status)
      ? error.status
      : undefined
    const metadata = extractGeminiSafeMetadata(error, capturedRetryAfter)
    throw new ProviderRequestError(
      candidate.label,
      status,
      status ? `Gemini request failed (HTTP ${status}).` : 'Gemini request failed.',
      metadata,
      0,
      status === undefined ? 'transport-indeterminate' : 'provider-response',
    )
  }

  const finishReason = response.candidates?.[0]?.finishReason
  if (finishReason !== 'STOP') {
    if (finishReason === 'MAX_TOKENS') {
      throw new ProviderRequestError(candidate.label, undefined, `Gemini response was truncated at ${maxTokens} output tokens.`)
    }
    const reason = typeof finishReason === 'string' ? finishReason : 'unknown'
    throw new ProviderRequestError(candidate.label, undefined, `Gemini response was incomplete (finish reason: ${reason}).`)
  }

  const text = response.text
  if (typeof text !== 'string' || !text.trim()) {
    throw new ProviderRequestError(candidate.label, undefined, 'Gemini returned no text.')
  }

  const usage = response.usageMetadata
  const promptTokens = validTokenCount(usage?.promptTokenCount)
  const completionTokens = validTokenCount(usage?.candidatesTokenCount)
  return {
    text,
    model: response.modelVersion?.trim() || candidate.model,
    latencyMs: Date.now() - startedAt,
    promptTokens: promptTokens ?? 0,
    completionTokens: completionTokens ?? 0,
    usageAvailable: promptTokens !== undefined && completionTokens !== undefined,
  }
}

export function getActiveProviderId(): ProviderId {
  return activeProvider()
}

export async function callProviderAdapter(
  candidate: ProviderCandidate,
  prompt: string,
  systemPrompt: string,
  temperature: number,
  maxTokens: number,
  signal: AbortSignal,
): Promise<AdapterResult> {
  if (candidate.id === 'gemini') {
    return callGemini(candidate, prompt, systemPrompt, temperature, maxTokens, signal)
  }
  return callOpenAICompatible(candidate, prompt, systemPrompt, temperature, maxTokens, signal)
}

export const DEFAULT_PROVIDER_ORDER = DEFAULT_PROVIDER
