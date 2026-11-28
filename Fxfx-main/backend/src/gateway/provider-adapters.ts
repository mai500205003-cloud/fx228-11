export type ProviderId = 'groq'
export type ProviderSelection = ProviderId | 'auto'
export type ProviderLabel = 'Groq'

export interface ProviderCandidate {
  id: ProviderId
  label: ProviderLabel
  apiKey: string
  model: string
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
}

const LABEL: ProviderLabel = 'Groq'
const ENDPOINT = 'https://api.groq.com/openai/v1/chat/completions'
const DEFAULT_MODEL = 'llama-3.3-70b-versatile'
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

function modelList(): string[] {
  const allowed = (process.env.GROQ_MODELS || '')
    .split(',')
    .map(model => model.trim())
    .filter(Boolean)
  if (allowed.length) return [...new Set(allowed)]

  const defaults = [
    process.env.GROQ_MODEL?.trim(),
    ...Object.values(TASK_SUFFIX).map(suffix => process.env[`GROQ_MODEL_${suffix}`]?.trim()),
    DEFAULT_MODEL,
  ]
  return [...new Set(defaults.filter((model): model is string => !!model))]
}

function modelForTask(task: string): string {
  const suffix = TASK_SUFFIX[task]
  return (suffix ? process.env[`GROQ_MODEL_${suffix}`]?.trim() : undefined)
    || process.env.GROQ_MODEL?.trim()
    || DEFAULT_MODEL
}

export function getProviderStatus(): ProviderModelStatus[] {
  return [{
    id: 'groq',
    label: LABEL,
    configured: usableSecret(process.env.GROQ_API_KEY),
    models: modelList(),
  }]
}

export function resolveProviderCandidates(
  selection: ProviderSelection | undefined,
  requestedModel: string | undefined,
  task: string,
): ProviderCandidate[] {
  const requested = selection || 'auto'
  if (requested !== 'auto' && requested !== 'groq') {
    throw new ProviderConfigurationError(`Unsupported provider: ${String(requested)}. Select Groq or auto.`)
  }
  if (requestedModel !== undefined && (typeof requestedModel !== 'string' || !requestedModel.trim() || requestedModel.length > 200)) {
    throw new Error('Model must be a non-empty string of at most 200 characters.')
  }
  if (requestedModel !== undefined && requested === 'auto') {
    throw new ProviderConfigurationError('Choose Groq before selecting a specific model.')
  }

  const apiKey = process.env.GROQ_API_KEY?.trim()
  if (!usableSecret(apiKey)) {
    throw new ProviderConfigurationError('Groq is not configured. Set GROQ_API_KEY in the server environment.')
  }

  const model = requestedModel || modelForTask(task)
  if (!modelList().includes(model)) {
    throw new ProviderConfigurationError(`Model "${model}" is not enabled for Groq. Add it to GROQ_MODELS or select a configured model.`)
  }
  return [{ id: 'groq', label: LABEL, apiKey, model }]
}

export function assertAnyProviderConfigured(): void {
  if (!usableSecret(process.env.GROQ_API_KEY)) {
    throw new ProviderConfigurationError('Groq is not configured. Set GROQ_API_KEY in the server environment.')
  }
}

export function getProviderCostRates(): { input: number; output: number } {
  const input = Number(process.env.GROQ_INPUT_COST_USD_PER_1K || '0.00059')
  const output = Number(process.env.GROQ_OUTPUT_COST_USD_PER_1K || '0.00079')
  if (!Number.isFinite(input) || input <= 0 || !Number.isFinite(output) || output <= 0) {
    throw new Error('GROQ input/output cost estimates must be positive finite USD amounts.')
  }
  return { input, output }
}

export class ProviderRequestError extends Error {
  constructor(
    readonly provider: ProviderLabel,
    readonly status?: number,
    message = `${provider} request failed${status ? ` (HTTP ${status})` : ''}.`,
    readonly responseMetadata?: ProviderErrorMetadata,
    readonly retries = 0,
  ) {
    super(message)
    this.name = 'ProviderRequestError'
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
    return code === undefined && type === undefined ? undefined : { code, type }
  } catch {
    return undefined
  }
}

export async function callGroq(
  candidate: ProviderCandidate,
  prompt: string,
  systemPrompt: string,
  temperature: number,
  maxTokens: number,
  signal: AbortSignal,
): Promise<AdapterResult> {
  const startedAt = Date.now()
  let response: Response
  try {
    response = await fetch(ENDPOINT, {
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
      }),
    })
  } catch (error) {
    if (signal.aborted) throw error
    throw new ProviderRequestError(candidate.label)
  }

  if (!response.ok) {
    const responseMetadata = await readProviderErrorMetadata(response)
    throw new ProviderRequestError(candidate.label, response.status, undefined, responseMetadata)
  }

  let payload: unknown
  try {
    payload = await response.json()
  } catch {
    throw new ProviderRequestError(candidate.label, response.status, 'Groq returned invalid JSON.')
  }
  if (!isRecord(payload)) {
    throw new ProviderRequestError(candidate.label, response.status, 'Groq returned an invalid response.')
  }

  const choices = Array.isArray(payload.choices) ? payload.choices : []
  const choice = isRecord(choices[0]) ? choices[0] : undefined
  const message = choice && isRecord(choice.message) ? choice.message : undefined
  const text = message?.content
  const finishReason = choice?.finish_reason
  if (finishReason !== 'stop') {
    if (finishReason === 'length') {
      throw new ProviderRequestError(candidate.label, response.status, `Groq response was truncated at ${maxTokens} output tokens.`)
    }
    const reason = typeof finishReason === 'string' && finishReason ? finishReason : 'unknown'
    throw new ProviderRequestError(candidate.label, response.status, `Groq response was incomplete (finish reason: ${reason}).`)
  }
  if (typeof text !== 'string' || !text.trim()) {
    throw new ProviderRequestError(candidate.label, response.status, 'Groq returned no text.')
  }
  if (typeof payload.model !== 'string' || !payload.model.trim()) {
    throw new ProviderRequestError(candidate.label, response.status, 'Groq response omitted the model name.')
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

export const DEFAULT_PROVIDER_ORDER = 'groq'
