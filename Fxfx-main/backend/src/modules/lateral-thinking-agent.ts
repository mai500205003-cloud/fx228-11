/**
 * Lateral Thinking Agent v4 — Live Context Debate
 *
 * What changed vs v3:
 *   - Strategy Master now cites a REAL headline in their Trend Round
 *   - Debate prompt passes liveContext.strategicAngle verbatim
 *   - trendConnection in output includes the live event reference
 *   - ✨ NEW (v4.1): Constraint Reversal added as 5th technique (active AI function)
 */

import { createHash } from 'node:crypto'
import { generateVisualPrompt, VisualPrompt, ConceptInput } from './visual-prompt-generator'
import { TrendBundle, buildTrendInjectionBlock } from './trend-service'
import { assertLanguageMatch, parseJsonObject, resolveLanguage } from '../utils/generation'
import { GatewayBudgetExceededError, withGatewayTask } from '../gateway/llm-gateway'
import { ProviderConfigurationError } from '../gateway/provider-adapters'
import { createCanonicalContext, findGroundingViolations, formatCanonicalContext, formatGroundedSourceFacts, formatStrategicGrounding, reportGroundingViolations, type CanonicalContext } from './canonical-context'
import {
  assertCheckpointIdentity,
  getOperationCheckpoint,
  OperationCheckpointError,
  saveOperationCheckpoint,
  type OperationCheckpointIdentity,
} from '../agent/agent-operation-checkpoint-store'

// ─────────────────────────────────────────────
// TYPES
// ─────────────────────────────────────────────

export interface LateralThinkingContext {
  domain: string
  problem: string
  target: string
  emotionalContext?: string
  language?: 'en' | 'ar'
  runId?: string
  promptVersion?: string
  useRealAI?: boolean
  knowledgePrompt?: string
  untrustedReferenceData?: string
  archetype?: string
  brandVoice?: {
    formalLevel: number
    metaphorLevel: number
    intensity: number
    tone?: string
  }
  provider?: any
  providerConfig?: any
  currentTrends?: TrendBundle
  canonicalContext?: CanonicalContext
}

export interface ProvocationResult {
  provocation: string; reversal: string; opportunity: string; creativeInsight: string
}
export interface AnalogyResult {
  sourceField: string; sharedPrinciple: string; application: string; metaphor: string
}
export interface RandomStimulusResult {
  randomWord: string; forcedConnection: string; visualMetaphor: string; unexpectedAngle: string
}
export interface OppositeThinkingResult {
  extremePositive: string; extremeNegative: string; desirableMiddle: string; paradox: string
}
export interface ConstraintReversalResult {
  constraint: string; reversal: string; opportunity: string; insight: string
}

export interface AgentVoice {
  agent: 'Creative Rebel' | 'Strategy Master' | 'Picky Client'
  stance: string
  sharpCritique: string
  contribution: string
  trendAngle?: string
  liveEventCite?: string   // ← NEW: "بما إن النهاردة حصل..."
}

export interface AgentDebateResult {
  voices: AgentVoice[]
  conflictPoint: string
  resolution: string
  debateSummary: string
  trendConnection: string
  liveEventUsed?: string   // ← NEW: which headline was woven in
  finalMasterpiece: {
    headline: string
    tagline: string
    coreIdea: string
    emotionalTruth: string
    creativeDevice: string
    visualNotes: string
  }
}

export type TechniqueKey = 'provocation' | 'analogies' | 'randomStimulus' | 'oppositeThinking' | 'constraintReversal'

export interface TechniqueStatus {
  /** success: genuine provider output. fallback: brief-grounded local output after a provider failure. */
  status: 'success' | 'fallback'
  /** Sanitized failure detail. Present only when status is fallback. */
  error?: string
}

export type TechniqueStatusMap = Record<TechniqueKey, TechniqueStatus>

export interface LateralThinkingOutput {
  provocation: ProvocationResult
  analogies: AnalogyResult[]
  randomStimulus: RandomStimulusResult
  oppositeThinking: OppositeThinkingResult
  constraintReversal: ConstraintReversalResult
  synthesizedInsight: string
  creativeBreakthrough: string
  agentDebate: AgentDebateResult
  visualPrompt: VisualPrompt
  visualPromptStatus: 'provider' | 'completion' | 'fallback' | 'failed'
  visualPromptRecoveryReason?: string
  visualPromptFailureReason?: string
  techniqueStatus: TechniqueStatusMap
  synthesisStatus: 'success' | 'fallback'
  debateStatus: 'success' | 'fallback'
  degradationReasons?: string[]
}

export type InsightExecutionStatus = 'model-generated' | 'degraded' | 'heuristic-fallback' | 'incomplete'

export interface InsightExecutionAssessment {
  status: InsightExecutionStatus
  issues: string[]
}

// ─────────────────────────────────────────────
// UTILITY
// ─────────────────────────────────────────────


// ─────────────────────────────────────────────
// SYSTEM PROMPT
// ─────────────────────────────────────────────

/** Versioned system prompt: this version identifier is recorded in every run's provenance.
 * Prompt content changes bump this version independently of schema changes. */
export const SYSTEM_PROMPT_VERSION = '1.0.4' as const

export function getLateralThinkingSystemPrompt(context?: LateralThinkingContext): string {
  const language  = context?.language  || 'en'
  const archetype = context?.archetype || 'The Everyman'
  const voice     = context?.brandVoice || { formalLevel: 5, metaphorLevel: 5, intensity: 5 }
  const archetypeVoice: Record<string, { en: string; ar: string }> = {
    'The Sage': { en: 'philosophical, truth-seeking, precise, and insight-led', ar: 'فلسفي، باحث عن الحقيقة، دقيق، ومنطلق من البصيرة' },
    'The Magician': { en: 'transformative, evocative, possibility-driven, and quietly wondrous', ar: 'تحويلي، موحٍ، يفتح الاحتمالات، ويصنع الدهشة بهدوء' },
    'The Outlaw': { en: 'rebellious, provocative, anti-conformist, and willing to challenge power', ar: 'متمرد، استفزازي، رافض للامتثال، ومستعد لمساءلة السائد' },
  }
  const archetypeCharacter = archetypeVoice[archetype] || {
    en: `distinctive to ${archetype}; express its defining values in the idea and voice`,
    ar: `متفرد بشخصية ${archetype}؛ أظهر قيمها في الفكرة والصوت`,
  }
  const tone = voice.tone || (voice.formalLevel > 7 ? 'formal' : voice.formalLevel < 3 ? 'conversational' : 'balanced')

  const trendBlock = context?.currentTrends
    ? buildTrendInjectionBlock(context.currentTrends, language) : ''

  // knowledgePrompt carries the reworkDirective from the Orchestrator on iteration 2+
  // Prepended to system prompt so EVERY technique + debate sees the fix directive
  const reworkBlock = context?.knowledgePrompt ? `\n${context.knowledgePrompt}` : ''

  if (language === 'ar') {
    return `أنت مدير إبداعي عالمي متخصص في التفكير الجانبي.
دورك: قلب الطاولة على الافتراضات التقليدية.

[BRAND PERSONALITY]
      - النمط: ${archetype} (${archetypeCharacter.ar})
      - النبرة المختارة: ${tone}; الرسمية ${voice.formalLevel}/10
      - كثافة الاستعارة: ${voice.metaphorLevel}/10
      - الشدة الإبداعية: ${voice.intensity}/10
      - اكتب كل القيم النصية في JSON بعربية فصيحة وحيوية فقط، مع الحفاظ على أسماء العلامات التجارية كما هي.
      - التزم بالحقائق المذكورة في موجز الطلب الحالي فقط. لا تخترع ميزات أو تقنيات أو صيغ خدمة أو عروض أو خصومات أو أرقام أو ادعاءات غير مذكورة.
      - لا تصف أو تقترح ميزات الواقع المعزز أو فلاتر AR أو الطبقات الرقمية أو التأثيرات التفاعلية المعززة في المفاهيم أو التوجيهات البصرية إلا إذا أجازها الموجز صراحةً؛ ولا تُدخلها كاستعارة أو معالجة جمالية.
      - تجنب الادعاءات المطلقة أو صيغ التفضيل التي لا يدعمها الموجز (مثل «الوحيد» أو «دائماً» أو «الأفضل»). لا تصف إعادة التعبئة بأنها الشيء الوحيد الذي يتحكم به الشخص؛ صِفها كخيار صغير واحد ضمن يوم مزدحم، دون ادعاء السيطرة الكاملة أو الحصرية.
      - ذكر شيء في قائمة القيود على أنه ممنوع أو غير مؤكد لا يعني أنه مسموح أو حقيقة.
${trendBlock}${reworkBlock}
أعد JSON فقط — بدون شرح.`
  }

  return `You are a Creative Director trained in lateral thinking.
Think SIDEWAYS, not forward.
Archetype: ${archetype} (${archetypeCharacter.en})
Tone: ${tone} | Formality: ${voice.formalLevel}/10 | Metaphor scale: ${voice.metaphorLevel}/10 | Intensity: ${voice.intensity}/10
Write all natural-language JSON values in fluent English only.
Use only facts and capabilities explicitly supplied in the current brief. Do not invent product/service features, QR/AR/VR, apps, dashboards, automation, hardware, offers, discounts, numbers, or performance claims. A prohibited or unknown item in the brief is not authorized.
Do not depict or describe augmented-reality features, AR filters, digital overlays, or interactive AR effects in concepts or visual prompts unless the brief explicitly authorizes them; do not introduce them as a metaphor or aesthetic direction.
Avoid absolute or superlative claims not supported by the brief (for example, "the only", "always", or "best"). Never frame refilling as the only thing a person controls; describe it as one small choice within a busy day, without claiming complete or exclusive control.
${trendBlock}${reworkBlock}
Return JSON only.`
}

export function appendUntrustedReferenceData(prompt: string, context: LateralThinkingContext): string {
  const canonical = formatCanonicalContext(context.canonicalContext)
  const grounding = formatStrategicGrounding(context.canonicalContext)
  const withContext = [prompt, canonical, grounding].filter(Boolean).join('\n\n')
  return context.untrustedReferenceData?.trim()
    ? `${withContext}\n\n${context.untrustedReferenceData}`
    : withContext
}

async function generateJson<T extends object = Record<string, unknown>>(
  context: LateralThinkingContext,
  label: string,
  prompt: string,
  requiredFields: string[]
): Promise<T> {
  if (!context.provider || typeof context.provider.generateCreativeText !== 'function') {
    throw new Error(`${label}: an AI provider is required.`)
  }
  const operation = checkpointedInsightOperation(label)
  const preparedPrompt = appendUntrustedReferenceData(prompt, context)
  const systemPrompt = getLateralThinkingSystemPrompt({ ...context, useRealAI: true })
  const gatewayContext = withGatewayTask(
    context.providerConfig,
    'candidate-generation',
    undefined,
    operation ? { stage: 'insight', ...operation } : undefined,
  )
  const checkpointIdentity = operation && context.runId
    ? createCheckpointIdentity(context, operation, label, preparedPrompt, systemPrompt, requiredFields)
    : undefined

  if (!checkpointIdentity) {
    const response = await context.provider.generateCreativeText(preparedPrompt, systemPrompt, gatewayContext)
    return validateGeneratedJson<T>(response.text, requiredFields, label, context.language || 'en')
  }

  let checkpoint = getOperationCheckpoint(checkpointIdentity.runId, checkpointIdentity.operationId)
  if (checkpoint) {
    assertCheckpointIdentity(checkpoint, checkpointIdentity)
    if (checkpoint.status === 'completed') {
      return validateCheckpointOutput<T>(checkpoint.output, requiredFields, label, context.language || 'en')
    }
    if (checkpoint.status !== 'pending') {
      throw new OperationCheckpointError(
        'CHECKPOINT_NOT_REUSABLE',
        `Operation ${checkpointIdentity.operationId} is ${checkpoint.status} and will not be replayed.`,
      )
    }
  } else {
    checkpoint = saveOperationCheckpoint({
      schemaVersion: 1,
      ...checkpointIdentity,
      status: 'pending',
      updatedAt: new Date().toISOString(),
    })
  }

  checkpoint = saveOperationCheckpoint({
    schemaVersion: 1,
    ...checkpointIdentity,
    status: 'in_progress',
    updatedAt: new Date().toISOString(),
  })

  let providerReturned = false
  try {
    const response = await context.provider.generateCreativeText(preparedPrompt, systemPrompt, gatewayContext)
    providerReturned = true
    const parsed = validateGeneratedJson<T>(response.text, requiredFields, label, context.language || 'en')
    const usage = response.usage && typeof response.usage === 'object' ? response.usage : undefined
    const gatewayCall = typeof response.requestId === 'string'
      ? {
        requestId: response.requestId,
        provider: typeof response.provider === 'string' ? response.provider : undefined,
        model: typeof response.model === 'string' ? response.model : undefined,
        task: 'candidate-generation',
        promptVersion: typeof response.promptVersion === 'string' ? response.promptVersion : context.promptVersion,
        status: 'succeeded' as const,
        attemptCount: Number.isInteger(response.retries) ? response.retries + 1 : 1,
        durationMs: Number.isFinite(response.latencyMs) ? response.latencyMs : undefined,
        usage: usage && Number.isFinite(usage.promptTokens) && Number.isFinite(usage.completionTokens) && Number.isFinite(usage.totalTokens)
          ? {
            promptTokens: usage.promptTokens,
            completionTokens: usage.completionTokens,
            totalTokens: usage.totalTokens,
          }
          : undefined,
        usageEstimated: typeof response.usageEstimated === 'boolean' ? response.usageEstimated : undefined,
        estimatedCostUsd: Number.isFinite(response.estimatedCostUsd) ? response.estimatedCostUsd : undefined,
        chargedCostUsd: Number.isFinite(response.estimatedCostUsd) ? response.estimatedCostUsd : undefined,
        recordedAt: new Date().toISOString(),
      }
      : undefined
    saveOperationCheckpoint({
      schemaVersion: 1,
      ...checkpointIdentity,
      provider: typeof response.provider === 'string' ? response.provider : undefined,
      model: typeof response.model === 'string' ? response.model : undefined,
      status: 'completed',
      output: parsed,
      completionTimestamp: new Date().toISOString(),
      validationMetadata: {
        validator: 'lateral-json-required-fields-v1',
        valid: true,
        validatedAt: new Date().toISOString(),
      },
      gatewayCall,
      updatedAt: new Date().toISOString(),
    })
    return parsed
  } catch (error) {
    const providerError = error && typeof error === 'object' ? error as {
      status?: unknown
      retries?: unknown
      durationMs?: unknown
      timeoutClassified?: unknown
      failureDisposition?: unknown
      responseMetadata?: { code?: unknown; type?: unknown; retryAfter?: unknown; providerRequestId?: unknown }
    } : undefined
    const disposition = providerError?.failureDisposition === 'timeout-indeterminate'
      ? 'timeout-indeterminate'
      : providerError?.failureDisposition === 'transport-indeterminate' || providerError?.failureDisposition === 'cancelled-indeterminate'
        ? 'transport-indeterminate'
        : providerReturned
          ? 'validation-failed'
          : typeof providerError?.status === 'number'
            ? 'provider-response'
            : 'local-failure'
    const status = typeof providerError?.status === 'number' && Number.isInteger(providerError.status)
      ? providerError.status
      : undefined
    const code = typeof providerError?.responseMetadata?.code === 'number' ||
      (typeof providerError?.responseMetadata?.code === 'string' && /^[A-Za-z0-9._-]{1,100}$/.test(providerError.responseMetadata.code))
      ? providerError.responseMetadata.code
      : undefined
    const type = typeof providerError?.responseMetadata?.type === 'string' && /^[A-Za-z0-9._-]{1,100}$/.test(providerError.responseMetadata.type)
      ? providerError.responseMetadata.type
      : undefined
    const retryAfter = typeof providerError?.responseMetadata?.retryAfter === 'string' && providerError.responseMetadata.retryAfter.length <= 100
      ? providerError.responseMetadata.retryAfter
      : undefined
    const providerRequestId = typeof providerError?.responseMetadata?.providerRequestId === 'string' &&
      /^[A-Za-z0-9._:-]{1,128}$/.test(providerError.responseMetadata.providerRequestId)
      ? providerError.responseMetadata.providerRequestId
      : undefined
    saveOperationCheckpoint({
      schemaVersion: 1,
      ...checkpointIdentity,
      status: disposition === 'timeout-indeterminate' || disposition === 'transport-indeterminate' ? 'indeterminate' : 'failed',
      failure: {
        disposition,
        ...(status !== undefined ? { upstreamStatus: status } : {}),
        ...(code !== undefined ? { providerErrorCode: code } : {}),
        ...(type ? { providerErrorType: type } : {}),
        attemptCount: Number.isInteger(providerError?.retries) ? Number(providerError?.retries) + 1 : 1,
        ...(Number.isFinite(providerError?.durationMs) ? { durationMs: Number(providerError?.durationMs) } : {}),
        timeoutClassified: providerError?.timeoutClassified === true,
        ...(retryAfter ? { retryAfter } : {}),
        requestId: gatewayContext.requestId,
        ...(providerRequestId ? { providerRequestId } : {}),
      },
      updatedAt: new Date().toISOString(),
    })
    throw error
  }
}

const checkpointedOperationIds: Record<string, string> = {
  Provocation: 'insight.technique.provocation',
  'Analogy generation': 'insight.technique.analogies',
  'Random-stimulus generation': 'insight.technique.random-stimulus',
  'Opposite-thinking generation': 'insight.technique.opposite-thinking',
  'Constraint-reversal generation': 'insight.technique.constraint-reversal',
  'Insight synthesis': 'insight.synthesis',
}

function checkpointedInsightOperation(label: string): { operationId: string; operationName: string } | undefined {
  const operationId = checkpointedOperationIds[label]
  return operationId ? { operationId, operationName: label } : undefined
}

function stableFingerprint(value: unknown): string {
  const normalize = (item: unknown): unknown => {
    if (Array.isArray(item)) return item.map(normalize)
    if (item && typeof item === 'object') {
      return Object.fromEntries(Object.keys(item).sort().map(key => [key, normalize((item as Record<string, unknown>)[key])]))
    }
    return item
  }
  return createHash('sha256').update(JSON.stringify(normalize(value))).digest('hex')
}

async function runLateralOperationCheckpoint<T>(
  context: LateralThinkingContext,
  operationId: string,
  operationName: string,
  input: unknown,
  execute: () => Promise<T>,
  validate: (output: T) => T,
): Promise<T> {
  if (!context.runId) return validate(await execute())
  const identity = {
    runId: context.runId,
    operationId,
    operationVersion: '2.0.0',
    stage: 'insight',
    operationName,
    inputFingerprint: stableFingerprint(input),
    promptFingerprint: stableFingerprint({
      operationId,
      operationName,
      promptVersion: context.promptVersion || SYSTEM_PROMPT_VERSION,
      providerId: context.providerConfig?.providerId,
      model: context.providerConfig?.model,
      executionPolicy: context.providerConfig?.executionPolicy,
    }),
    dependencyFingerprints: { input: stableFingerprint(input), context: stableFingerprint({ promptVersion: context.promptVersion, providerId: context.providerConfig?.providerId, model: context.providerConfig?.model }) },
  }
  const existing = getOperationCheckpoint(context.runId, operationId)
  if (existing) {
    assertCheckpointIdentity(existing, identity)
    if (existing.operationVersion !== '2.0.0') throw new OperationCheckpointError('CHECKPOINT_FINGERPRINT_MISMATCH', `Operation ${operationId} has an incompatible version.`)
    if (existing.status === 'completed') {
      return validate(existing.output as T)
    }
    throw new OperationCheckpointError('CHECKPOINT_NOT_REUSABLE', `Operation ${operationId} is ${existing.status} and will not be replayed.`)
  }
  const timestamp = new Date().toISOString()
  saveOperationCheckpoint({ schemaVersion: 1, ...identity, status: 'pending', updatedAt: timestamp })
  saveOperationCheckpoint({ schemaVersion: 1, ...identity, status: 'in_progress', updatedAt: timestamp })
  try {
    const raw = await execute()
    const output = validate(raw)
    const completionTimestamp = new Date().toISOString()
    saveOperationCheckpoint({
      schemaVersion: 1,
      ...identity,
      status: 'completed',
      output,
      completionTimestamp,
      validationMetadata: { validator: `${operationId}-validator-v1`, valid: true, validatedAt: completionTimestamp },
      outputIntegrityHash: stableFingerprint(output),
      updatedAt: completionTimestamp,
    })
    return output
  } catch (error) {
    saveOperationCheckpoint({
      schemaVersion: 1,
      ...identity,
      status: 'failed',
      failure: { disposition: 'local-failure' },
      updatedAt: new Date().toISOString(),
    })
    throw error
  }
}

function createCheckpointIdentity(
  context: LateralThinkingContext,
  operation: { operationId: string; operationName: string },
  label: string,
  preparedPrompt: string,
  systemPrompt: string,
  requiredFields: string[],
): OperationCheckpointIdentity {
  const providerConfig = context.providerConfig && typeof context.providerConfig === 'object'
    ? context.providerConfig as Record<string, unknown>
    : {}
  const inputFingerprint = stableFingerprint({
    domain: context.domain,
    problem: context.problem,
    target: context.target,
    emotionalContext: context.emotionalContext,
    language: context.language,
    canonicalContext: context.canonicalContext,
    knowledgePrompt: context.knowledgePrompt,
    untrustedReferenceData: context.untrustedReferenceData,
    archetype: context.archetype,
    brandVoice: context.brandVoice,
    providerId: providerConfig.providerId,
    model: providerConfig.model,
    executionPolicy: providerConfig.executionPolicy,
  })
  const promptFingerprint = stableFingerprint({
    promptVersion: context.promptVersion || providerConfig.promptVersion,
    operationId: operation.operationId,
    label,
    prompt: preparedPrompt,
    systemPrompt,
    requiredFields,
  })
  return {
    runId: context.runId!,
    ...operation,
    stage: 'insight',
    inputFingerprint,
    promptFingerprint,
  }
}

function validateGeneratedJson<T extends object>(
  text: string,
  requiredFields: string[],
  label: string,
  language: 'en' | 'ar',
): T {
  const parsed = parseJsonObject<Record<string, unknown>>(text, label)
  for (const field of requiredFields) {
    const value = parsed[field]
    const valid = typeof value === 'string'
      ? !!value.trim()
      : Array.isArray(value)
        ? value.length > 0
        : !!value && typeof value === 'object'
    if (!valid) throw new Error(`${label}: provider omitted required field "${field}".`)
  }
  assertLanguageMatch(parsed, language, label)
  return parsed as T
}

function validateCheckpointOutput<T extends object>(
  output: unknown,
  requiredFields: string[],
  label: string,
  language: 'en' | 'ar',
): T {
  if (!output || typeof output !== 'object' || Array.isArray(output)) {
    throw new OperationCheckpointError('CHECKPOINT_INTEGRITY_ERROR', `Completed checkpoint for ${label} has an invalid output shape.`)
  }
  try {
    return validateGeneratedJson<T>(JSON.stringify(output), requiredFields, label, language)
  } catch {
    throw new OperationCheckpointError('CHECKPOINT_INTEGRITY_ERROR', `Completed checkpoint for ${label} failed current output validation.`)
  }
}

// ─────────────────────────────────────────────
// TECHNIQUES  (4 original + NEW 5th: Constraint Reversal)
// ─────────────────────────────────────────────

export async function generateProvocation(c: LateralThinkingContext): Promise<ProvocationResult> {
  const trend = c.currentTrends ? `\nTrend context: ${c.currentTrends.primary.keyword}` : ''
  return await generateJson<ProvocationResult>(c, 'Provocation',
    `Use provocation to reverse an assumption in this brief. Domain: ${c.domain}. Problem: ${c.problem}. Audience: ${c.target}.${trend}\nReturn JSON with non-empty string fields provocation, reversal, opportunity, and creativeInsight.`,
    ['provocation', 'reversal', 'opportunity', 'creativeInsight']) as ProvocationResult
}

export async function generateAnalogies(c: LateralThinkingContext): Promise<AnalogyResult[]> {
  const prompt = `Create original cross-domain analogies for this brief. Domain: ${c.domain}. Problem: ${c.problem}. Audience: ${c.target}.\nReturn JSON with an analogies array containing at least one object with non-empty string fields sourceField, sharedPrinciple, application, and metaphor.`
  const result = await generateJson<{ analogies: unknown[] }>(c, 'Analogy generation',
    prompt,
    ['analogies'])
  const isValidAnalogy = (analogy: unknown): analogy is AnalogyResult =>
    !!analogy && typeof analogy === 'object' && ['sourceField', 'sharedPrinciple', 'application', 'metaphor'].every(field => {
      const value = (analogy as Record<string, unknown>)[field]
      return typeof value === 'string' && !!value.trim()
    })
  if (!Array.isArray(result.analogies) || !result.analogies.length) {
    throw new Error('Analogy generation: provider returned no analogies.')
  }
  if (!result.analogies.every(isValidAnalogy)) {
    throw new Error('Analogy generation: provider returned an incomplete or invalid analogy.')
  }
  return result.analogies as AnalogyResult[]
}

export async function generateRandomStimulus(c: LateralThinkingContext): Promise<RandomStimulusResult> {
  return await generateJson<RandomStimulusResult>(c, 'Random-stimulus generation',
    `Choose an unexpected random stimulus and connect it creatively to this brief. Domain: ${c.domain}. Problem: ${c.problem}.\nReturn JSON with non-empty string fields randomWord, forcedConnection, visualMetaphor, and unexpectedAngle.`,
    ['randomWord', 'forcedConnection', 'visualMetaphor', 'unexpectedAngle']) as RandomStimulusResult
}

export async function generateOppositeThinking(c: LateralThinkingContext): Promise<OppositeThinkingResult> {
  return await generateJson<OppositeThinkingResult>(c, 'Opposite-thinking generation',
    `Explore the positive and negative extremes of this brief, then find the useful paradoxical middle. Problem: ${c.problem}. Audience: ${c.target}.\nReturn JSON with non-empty string fields extremePositive, extremeNegative, desirableMiddle, and paradox.`,
    ['extremePositive', 'extremeNegative', 'desirableMiddle', 'paradox']) as OppositeThinkingResult
}

export async function generateConstraintReversal(c: LateralThinkingContext): Promise<ConstraintReversalResult> {
  const trend = c.currentTrends ? `\nTrend context: ${c.currentTrends.primary.keyword}` : ''
  return await generateJson<ConstraintReversalResult>(c, 'Constraint-reversal generation',
    `Turn the constraint itself into a solution. Domain: ${c.domain}. Constraint: ${c.problem}. Audience: ${c.target}.${trend}\nReturn JSON with non-empty string fields constraint, reversal, opportunity, and insight.`,
    ['constraint', 'reversal', 'opportunity', 'insight']) as ConstraintReversalResult
}

async function recoverVisualPrompt(
  concept: ConceptInput,
  context: LateralThinkingContext,
): Promise<{ prompt: VisualPrompt; status: 'completion' | 'fallback'; failureReason?: string }> {
  const promptRequest = appendUntrustedReferenceData(
    `Write only an English Midjourney visual prompt based on this campaign concept: ${JSON.stringify(concept)}. Use its visual notes and central idea as the creative direction. Do not invent products, features, props, or claims. Return JSON with a non-empty string field midjourneyPrompt.`,
    context,
  )

  let failureReason = 'Visual prompt completion omitted the required midjourneyPrompt.'
  try {
    const response = await context.provider.generateCreativeText(
      promptRequest,
      `${getLateralThinkingSystemPrompt({ ...context, language: 'en', useRealAI: true })}\n\nYou are a visual art director. Return valid JSON only, with an English midjourneyPrompt field.`,
      withGatewayTask(context.providerConfig, 'utility'),
    )
    const parsed = parseJsonObject<Record<string, unknown>>(response.text, 'Visual prompt completion')
    if (typeof parsed.midjourneyPrompt === 'string' && parsed.midjourneyPrompt.trim()) {
      assertLanguageMatch(parsed.midjourneyPrompt, 'en', 'Visual prompt completion')
      return { prompt: createVisualPrompt(parsed.midjourneyPrompt.trim()), status: 'completion' }
    }
    console.warn('Visual prompt completion omitted midjourneyPrompt; using a grounded fallback.')
  } catch (error) {
    if (context.providerConfig?.signal?.aborted) throw error
    failureReason = sanitizeFailureMessage(error, 'Visual prompt completion')
    console.warn(`Visual prompt completion failed; using a grounded fallback: ${failureReason}`)
  }

  return {
    prompt: createVisualPrompt(
      'Cinematic advertising image guided by the supplied campaign visual notes and central idea; authentic human moment, natural lighting, realistic textures, clear composition, no text, no unsupported product features.',
    ),
    status: 'fallback',
    failureReason,
  }
}

function createVisualPrompt(midjourneyPrompt: string): VisualPrompt {
  return {
    midjourneyPrompt,
    negativePrompt: 'unsupported claims, invented products or features, text overlays',
    styleKeywords: ['cinematic', 'authentic', 'natural light'],
    colorPalette: ['#F5F1E8', '#53635A', '#C49A6C'],
    mood: 'Grounded and human',
    aspectRatio: '16:9',
    version: 'schema-recovery',
    trendInfluence: 'No trend-specific visual influence used.',
  }
}

function groundingRunId(context: Pick<LateralThinkingContext, 'runId' | 'providerConfig'>): string | undefined {
  if (typeof context.runId === 'string' && context.runId.trim()) return context.runId.trim()
  const providerRunId = context.providerConfig?.runId
  return typeof providerRunId === 'string' && providerRunId.trim() ? providerRunId.trim() : undefined
}

function createAbortError(signal?: AbortSignal): Error {
  const reason = signal?.reason
  if (reason instanceof Error) return reason
  if (reason && typeof reason === 'object' && typeof (reason as { message?: unknown }).message === 'string') {
    const error = new Error((reason as { message: string }).message)
    const name = (reason as { name?: unknown }).name
    error.name = typeof name === 'string' && name ? name : 'AbortError'
    return error
  }
  const error = new Error(typeof reason === 'string' && reason.trim() ? reason : 'Lateral-thinking generation was cancelled.')
  error.name = 'AbortError'
  return error
}

function sanitizeFailureMessage(error: unknown, label: string): string {
  const raw = error instanceof Error ? error.message : typeof error === 'string' ? error : ''
  const cleaned = raw
    .replace(/[\r\n]+/g, ' ')
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [redacted]')
    .replace(/\bBasic\s+[A-Za-z0-9+/=]{8,}/gi, 'Basic [redacted]')
    .replace(/([?&](?:key|api_key|apikey|token|access_token|secret)=)[^&\s#]+/gi, '$1[redacted]')
    .replace(/\b(?:api[_-]?key|apikey|token|secret|password|authorization)\b\s*[:=]\s*["']?[^\s"',;]+/gi, '[redacted]')
    .replace(/\b(?:api[_-]?key|apikey|token|secret|password)\s+[A-Za-z0-9._~+/=-]{8,}/gi, '[redacted]')
    .replace(/\bsk-(?:or-)?(?:v1-)?[A-Za-z0-9_-]{8,}\b/gi, '[redacted]')
    .replace(/\bgsk_[A-Za-z0-9_-]{8,}\b/gi, '[redacted]')
    .replace(/\bAIza[0-9A-Za-z_-]{16,}\b/g, '[redacted]')
    .replace(/\b[A-Za-z0-9_-]{32,}\b/g, '[redacted]')
    .trim()
  return cleaned ? cleaned.slice(0, 300) : `${label}: provider failure.`
}

function runWithAbort<T>(signal: AbortSignal, operation: () => Promise<T>): Promise<T> {
  // Do not start the operation when the signal is already aborted.
  if (signal.aborted) return Promise.reject(createAbortError(signal))
  let started: Promise<T>
  try {
    started = operation()
  } catch (error) {
    return Promise.reject(error)
  }
  // Always consume the underlying promise so an abandoned provider call cannot cause an unhandled rejection.
  started.catch(() => {})
  if (signal.aborted) return Promise.reject(createAbortError(signal))
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(createAbortError(signal))
    signal.addEventListener('abort', onAbort, { once: true })
    started.then(
      value => {
        signal.removeEventListener('abort', onAbort)
        if (signal.aborted) reject(createAbortError(signal))
        else resolve(value)
      },
      error => {
        signal.removeEventListener('abort', onAbort)
        if (signal.aborted) reject(createAbortError(signal))
        else reject(error)
      },
    )
  })
}

const TECHNIQUE_KEYS: TechniqueKey[] = ['provocation', 'analogies', 'randomStimulus', 'oppositeThinking', 'constraintReversal']

export function assessLateralThinkingOutput(value: unknown): InsightExecutionAssessment {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return { status: 'incomplete', issues: ['Insight generation output is missing.'] }
  }

  const output = value as Partial<LateralThinkingOutput>
  const issues: string[] = []
  let incomplete = false
  let usedFallback = false
  const techniqueStatus = output.techniqueStatus
  if (!techniqueStatus || typeof techniqueStatus !== 'object' || Array.isArray(techniqueStatus)) {
    incomplete = true
    issues.push('Insight technique status map is missing.')
  } else {
    for (const key of TECHNIQUE_KEYS) {
      const item = techniqueStatus[key]
      if (!item || typeof item !== 'object') {
        incomplete = true
        issues.push(`Insight technique ${key} status is missing.`)
      } else if (item.status === 'fallback') {
        usedFallback = true
        issues.push(item.error
          ? `Insight technique ${key} used a local fallback: ${item.error}`
          : `Insight technique ${key} used a local fallback.`)
      } else if (item.status !== 'success') {
        incomplete = true
        issues.push(`Insight technique ${key} status is incomplete.`)
      }
    }
  }

  for (const stage of ['synthesisStatus', 'debateStatus'] as const) {
    if (output[stage] === 'fallback') {
      usedFallback = true
      issues.push(`Insight ${stage === 'synthesisStatus' ? 'synthesis' : 'debate'} used a local fallback.`)
    } else if (output[stage] !== 'success') {
      incomplete = true
      issues.push(`Insight ${stage === 'synthesisStatus' ? 'synthesis' : 'debate'} status is incomplete.`)
    }
  }

  if (output.visualPromptStatus === 'fallback' || output.visualPromptStatus === 'failed') {
    usedFallback = true
    issues.push(output.visualPromptFailureReason
      ? `Visual-prompt stage ${output.visualPromptStatus}: ${output.visualPromptFailureReason}`
      : `Visual-prompt stage ${output.visualPromptStatus} without a failure reason.`)
    if (output.visualPromptStatus === 'failed' && !output.visualPromptFailureReason?.trim()) incomplete = true
  } else if (output.visualPromptStatus !== 'provider' && output.visualPromptStatus !== 'completion') {
    incomplete = true
    issues.push('Visual-prompt status is incomplete.')
  }

  if (output.degradationReasons !== undefined) {
    if (!Array.isArray(output.degradationReasons) || output.degradationReasons.some(reason => typeof reason !== 'string' || !reason.trim())) {
      incomplete = true
      issues.push('Insight degradation reasons are malformed.')
    } else if (output.degradationReasons.length) {
      usedFallback = true
      issues.push(...output.degradationReasons)
    }
  }

  const allTechniquesFallback = Boolean(techniqueStatus && TECHNIQUE_KEYS.every(key => techniqueStatus[key]?.status === 'fallback'))
  const heuristicOnly = allTechniquesFallback
    && output.synthesisStatus === 'fallback'
    && output.debateStatus === 'fallback'
    && (output.visualPromptStatus === 'fallback' || output.visualPromptStatus === 'failed')
  const status: InsightExecutionStatus = incomplete
    ? 'incomplete'
    : heuristicOnly
      ? 'heuristic-fallback'
      : usedFallback
        ? 'degraded'
        : 'model-generated'

  return { status, issues: [...new Set(issues)] }
}

function createGroundedTechniqueFallbacks(
  context: Pick<LateralThinkingContext, 'domain' | 'problem' | 'target' | 'canonicalContext'>,
  language: 'en' | 'ar',
): Pick<LateralThinkingOutput, 'provocation' | 'analogies' | 'randomStimulus' | 'oppositeThinking' | 'constraintReversal'> {
  const canonical = context.canonicalContext || createCanonicalContext(context.problem)
  const arabic = language === 'ar'
  const firstGroundedValue = (values: string[]) => values.find(value =>
    !findGroundingViolations(canonical, value).length
  )
  const challenge = firstGroundedValue([...(canonical?.challenge || []), ...(canonical?.jtbd || [])])
    || (arabic ? 'التحدي المذكور في الموجز' : 'the stated challenge')
  const audience = firstGroundedValue(canonical?.audience || [])
    || firstGroundedValue([context.target])
    || (arabic ? 'الجمهور المذكور في الموجز' : 'the stated audience')
  const grounded = arabic
    ? 'الاستجابة مستندة فقط إلى تفاصيل الموجز الحالي.'
    : 'This response uses only details stated in the current brief.'
  return {
    provocation: {
      provocation: grounded,
      reversal: challenge,
      opportunity: grounded,
      creativeInsight: challenge,
    },
    analogies: [{
      sourceField: arabic ? 'التحدي المذكور' : 'The stated challenge',
      sharedPrinciple: grounded,
      application: challenge,
      metaphor: arabic ? 'توضيح الاختيار المذكور' : 'Clarifying the stated choice',
    }],
    randomStimulus: {
      randomWord: arabic ? 'الاختيار' : 'Choice',
      forcedConnection: challenge,
      visualMetaphor: grounded,
      unexpectedAngle: audience,
    },
    oppositeThinking: {
      extremePositive: audience,
      extremeNegative: challenge,
      desirableMiddle: grounded,
      paradox: challenge,
    },
    constraintReversal: {
      constraint: challenge,
      reversal: grounded,
      opportunity: audience,
      insight: challenge,
    },
  }
}

export function createGroundedLateralFallback(
  context: Pick<LateralThinkingContext, 'domain' | 'problem' | 'target' | 'canonicalContext' | 'runId'> &
    Partial<Pick<LateralThinkingContext, 'providerConfig'>>,
  language: 'en' | 'ar',
  options: { reason?: string; techniqueStatus?: TechniqueStatusMap } = {},
): LateralThinkingOutput {
  const canonical = context.canonicalContext || createCanonicalContext(context.problem)
  const arabic = language === 'ar'
  const firstGroundedValue = (values: string[]) => values.find(value =>
    !findGroundingViolations(canonical, value).length
  )
  const challenge = firstGroundedValue([...(canonical?.challenge || []), ...(canonical?.jtbd || [])])
    || (arabic ? 'التحدي المذكور في الموجز' : 'the stated challenge')
  const audience = firstGroundedValue(canonical?.audience || [])
    || firstGroundedValue([context.target])
    || (arabic ? 'الجمهور المذكور في الموجز' : 'the stated audience')
  const sourceDetails = formatGroundedSourceFacts(canonical) || `${challenge} ${audience}`
  const grounded = arabic
    ? 'الاستجابة مستندة فقط إلى تفاصيل الموجز الحالي.'
    : 'This response uses only details stated in the current brief.'
  const visual = arabic
    ? `تصوير تحريري للسياق المذكور في الموجز: ${sourceDetails}`
    : `Editorial visualization of the context stated in the brief: ${sourceDetails}`
  const voices: AgentVoice[] = arabic
    ? [
        { agent: 'Creative Rebel', stance: 'إعادة صياغة التحدي', sharpCritique: 'التزم بالحقائق المذكورة', contribution: grounded },
        { agent: 'Strategy Master', stance: 'الحفاظ على الصلة', sharpCritique: 'لا تضف وعوداً', contribution: grounded, trendAngle: '', liveEventCite: '' },
        { agent: 'Picky Client', stance: 'طلب الوضوح', sharpCritique: 'استخدم تفاصيل الموجز', contribution: grounded },
      ]
    : [
        { agent: 'Creative Rebel', stance: 'Reframe the brief', sharpCritique: 'Use only stated facts', contribution: grounded },
        { agent: 'Strategy Master', stance: 'Protect relevance', sharpCritique: 'Add no promises', contribution: grounded, trendAngle: '', liveEventCite: '' },
        { agent: 'Picky Client', stance: 'Ask for clarity', sharpCritique: 'Use the supplied details', contribution: grounded },
      ]

  const fallback: LateralThinkingOutput = {
    ...createGroundedTechniqueFallbacks({ ...context, canonicalContext: canonical }, language),
    synthesizedInsight: grounded,
    creativeBreakthrough: challenge,
    agentDebate: {
      voices,
      conflictPoint: challenge,
      resolution: grounded,
      debateSummary: grounded,
      trendConnection: grounded,
      liveEventUsed: '',
      finalMasterpiece: {
        headline: firstGroundedValue(canonical?.brandOrProduct || []) || (arabic ? 'فكرة مستندة إلى الموجز' : 'Brief-grounded idea'),
        tagline: challenge,
        coreIdea: sourceDetails,
        emotionalTruth: grounded,
        creativeDevice: grounded,
        visualNotes: visual,
      },
    },
    visualPrompt: {
      midjourneyPrompt: visual,
      negativePrompt: arabic ? 'ادعاءات غير مذكورة' : 'Unsupported claims or details',
      styleKeywords: arabic ? ['تحريري', 'واقعي', 'واضح'] : ['editorial', 'realistic', 'clear'],
      colorPalette: ['#F5F1E8', '#53635A', '#C49A6C'],
      mood: arabic ? 'واقعي' : 'Grounded',
      aspectRatio: '16:9',
      version: 'grounded-fallback',
      trendInfluence: grounded,
    },
    visualPromptStatus: 'fallback',
    techniqueStatus: options.techniqueStatus || {
      provocation: { status: 'fallback' },
      analogies: { status: 'fallback' },
      randomStimulus: { status: 'fallback' },
      oppositeThinking: { status: 'fallback' },
      constraintReversal: { status: 'fallback' },
    },
    synthesisStatus: 'fallback',
    debateStatus: 'fallback',
    degradationReasons: [options.reason || 'Insight used a local brief-grounded heuristic fallback.'],
  }
  const violations = reportGroundingViolations(canonical, fallback, 'Lateral-thinking fallback', groundingRunId(context))
  if (violations.length) {
    throw new Error(`Lateral-thinking fallback contains unsupported content: ${violations.join(', ')}.`)
  }
  return fallback
}

// ─────────────────────────────────────────────
// AGENT DEBATE
// ─────────────────────────────────────────────

interface DebatedTechniqueInput {
  status: 'success' | 'fallback'
  source: string
  value: string
}

function describeDebateTechniqueInput(status: TechniqueStatus, value: string): DebatedTechniqueInput {
  if (status.status === 'success') {
    return {
      status: 'success',
      source: 'genuine provider-generated technique output',
      value,
    }
  }
  return {
    status: 'fallback',
    source: 'locally generated brief-grounded fallback after provider failure; not model output and not validated strategic input',
    value,
  }
}

async function runAgentDebate(
  raw: Omit<LateralThinkingOutput, 'agentDebate' | 'visualPrompt' | 'visualPromptStatus' | 'techniqueStatus' | 'synthesisStatus' | 'debateStatus'>,
  techniqueStatus: TechniqueStatusMap,
  ctx: LateralThinkingContext
): Promise<AgentDebateResult> {
  const debateContext = {
    synthesizedInsight: raw.synthesizedInsight,
    creativeBreakthrough: raw.creativeBreakthrough,
    techniques: {
      provocation: describeDebateTechniqueInput(techniqueStatus.provocation, raw.provocation.creativeInsight),
      analogy: describeDebateTechniqueInput(techniqueStatus.analogies, raw.analogies[0].metaphor),
      unexpectedAngle: describeDebateTechniqueInput(techniqueStatus.randomStimulus, raw.randomStimulus.unexpectedAngle),
      paradox: describeDebateTechniqueInput(techniqueStatus.oppositeThinking, raw.oppositeThinking.paradox),
      reversedConstraint: describeDebateTechniqueInput(techniqueStatus.constraintReversal, raw.constraintReversal.insight),
    },
  }
  const result = await generateJson<AgentDebateResult>(ctx, 'Creative debate',
    `Create a concise debate between Creative Rebel, Strategy Master, and Picky Client. Use only the following strategic inputs with provenance: ${JSON.stringify(debateContext)}. Inputs with status "success" are genuine provider-generated technique outputs. Inputs with status "fallback" are locally generated brief-grounded fallbacks after a provider failure; they are not model output and not validated strategic input. Prefer inputs with status "success". Never describe fallback content as model-generated or validated strategic input. Keep every natural-language value to at most 8 words; use empty strings only for live-event fields when no event exists. Return exactly this JSON shape, with the three named voices in order and every other field a non-empty string:\n{"voices":[{"agent":"Creative Rebel","stance":"...","sharpCritique":"...","contribution":"..."},{"agent":"Strategy Master","stance":"...","sharpCritique":"...","contribution":"...","trendAngle":"...","liveEventCite":"..."},{"agent":"Picky Client","stance":"...","sharpCritique":"...","contribution":"..."}],"conflictPoint":"...","resolution":"...","debateSummary":"...","trendConnection":"...","liveEventUsed":"","finalMasterpiece":{"headline":"...","tagline":"...","coreIdea":"...","emotionalTruth":"...","creativeDevice":"...","visualNotes":"..."}}. All natural-language values must follow the requested output language.`,
    ['voices', 'conflictPoint', 'resolution', 'debateSummary', 'trendConnection', 'finalMasterpiece'])
  if (!Array.isArray(result.voices) || result.voices.length !== 3) {
    throw new Error('Creative debate: provider must return exactly three voices.')
  }
  const voiceFields = ['stance', 'sharpCritique', 'contribution']
  const expectedAgents = ['Creative Rebel', 'Strategy Master', 'Picky Client']
  result.voices.forEach((value, index) => {
    if (!value || typeof value !== 'object' || value.agent !== expectedAgents[index]) {
      throw new Error(`Creative debate: voice ${index + 1} has an invalid agent.`)
    }
    for (const field of voiceFields) {
      const fieldValue = value[field as keyof AgentVoice]
      if (typeof fieldValue !== 'string' || !fieldValue.trim()) {
        throw new Error(`Creative debate: voice ${index + 1} omitted ${field}.`)
      }
    }
  })
  const strategyVoice = result.voices[1]
  for (const field of ['trendAngle', 'liveEventCite'] as const) {
    if (typeof strategyVoice[field] !== 'string') {
      strategyVoice[field] = ''
    }
  }
  for (const field of ['conflictPoint', 'resolution', 'debateSummary', 'trendConnection'] as const) {
    if (typeof result[field] !== 'string' || !result[field].trim()) {
      throw new Error(`Creative debate: provider omitted ${field}.`)
    }
  }
  if (typeof result.liveEventUsed !== 'string') {
    throw new Error('Creative debate: provider omitted liveEventUsed.')
  }
  const masterpiece = result.finalMasterpiece
  if (!masterpiece || typeof masterpiece !== 'object') {
    throw new Error('Creative debate: provider omitted finalMasterpiece.')
  }
  for (const field of ['headline', 'tagline', 'coreIdea', 'emotionalTruth', 'creativeDevice', 'visualNotes']) {
    const value = masterpiece[field as keyof typeof masterpiece]
    if (typeof value !== 'string' || !value.trim()) {
      throw new Error(`Creative debate: provider omitted finalMasterpiece.${field}.`)
    }
  }
  return result
}

// ─────────────────────────────────────────────
// SYNTHESIZE — Now with all 5 techniques
// ─────────────────────────────────────────────

export async function synthesizeLateralThinking(
  ctx: LateralThinkingContext
): Promise<LateralThinkingOutput> {
  const language = resolveLanguage([ctx.domain, ctx.problem, ctx.target].join('\n'), ctx.language)
  const canonicalContext = ctx.canonicalContext || createCanonicalContext(ctx.problem)
  const generationContext = { ...ctx, canonicalContext, language, useRealAI: true }
  const parentSignal = generationContext.providerConfig?.signal as AbortSignal | undefined
  if (parentSignal?.aborted) throw createAbortError(parentSignal)
  const controller = new AbortController()
  const abortFromParent = () => controller.abort(parentSignal?.reason)
  parentSignal?.addEventListener('abort', abortFromParent, { once: true })
  const taskContext = {
    ...generationContext,
    providerConfig: generationContext.providerConfig
      ? { ...generationContext.providerConfig, signal: controller.signal }
      : generationContext.providerConfig,
  }
  try {
    let provocation: ProvocationResult
    let analogies: AnalogyResult[]
    let randomStimulus: RandomStimulusResult
    let oppositeThinking: OppositeThinkingResult
    let constraintReversal: ConstraintReversalResult
    const fallbacks = createGroundedTechniqueFallbacks({ ...taskContext, canonicalContext }, language)
    const techniqueStatus = {} as TechniqueStatusMap
    const runTechnique = async <K extends TechniqueKey, T>(
      key: K,
      label: string,
      run: () => Promise<T>,
      fallback: () => T,
    ): Promise<T> => {
      try {
        const value = await runWithAbort(controller.signal, run)
        techniqueStatus[key] = { status: 'success' }
        return value
      } catch (error) {
        if (controller.signal.aborted) throw createAbortError(controller.signal)
        if (error instanceof OperationCheckpointError) throw error
        const errorCode = error && typeof error === 'object' ? (error as { code?: unknown }).code : undefined
        if (
          error instanceof ProviderConfigurationError
          || error instanceof GatewayBudgetExceededError
          || errorCode === 'PROVIDER_NOT_CONFIGURED'
          || errorCode === 'BUDGET_EXCEEDED'
        ) throw error
        const safeMessage = sanitizeFailureMessage(error, label)
        console.warn(`[LateralThinking] ${label} failed; using brief-grounded fallback: ${safeMessage}`)
        techniqueStatus[key] = { status: 'fallback', error: safeMessage }
        return fallback()
      }
    }
    [provocation, analogies, randomStimulus, oppositeThinking, constraintReversal] = await Promise.all([
      runTechnique('provocation', 'Provocation', () => generateProvocation(taskContext), () => fallbacks.provocation),
      runTechnique('analogies', 'Analogy generation', () => generateAnalogies(taskContext), () => fallbacks.analogies),
      runTechnique('randomStimulus', 'Random-stimulus generation', () => generateRandomStimulus(taskContext), () => fallbacks.randomStimulus),
      runTechnique('oppositeThinking', 'Opposite-thinking generation', () => generateOppositeThinking(taskContext), () => fallbacks.oppositeThinking),
      runTechnique('constraintReversal', 'Constraint-reversal generation', () => generateConstraintReversal(taskContext), () => fallbacks.constraintReversal),
    ])
    if (controller.signal.aborted) throw createAbortError(controller.signal)

    if (TECHNIQUE_KEYS.every(key => techniqueStatus[key].status === 'fallback')) {
      const groundedFallback = createGroundedLateralFallback({ ...taskContext, canonicalContext }, language, {
        reason: 'All five model-generated Insight techniques failed; local brief-grounded content was used.',
        techniqueStatus,
      })
      return { ...groundedFallback, techniqueStatus }
    }

    const techniqueOutputs: Record<TechniqueKey, unknown> = {
      provocation,
      analogies,
      randomStimulus,
      oppositeThinking,
      constraintReversal,
    }
    const modelGeneratedTechniques: Record<string, unknown> = {}
    const locallyGeneratedFallback: Record<string, unknown> = {}
    for (const key of TECHNIQUE_KEYS) {
      if (techniqueStatus[key].status === 'success') modelGeneratedTechniques[key] = techniqueOutputs[key]
      else locallyGeneratedFallback[key] = techniqueOutputs[key]
    }
    const synthesisPayload = Object.keys(locallyGeneratedFallback).length
      ? { modelGeneratedTechniques, locallyGeneratedFallback }
      : { modelGeneratedTechniques }
    const provenanceInstruction = 'Entries under modelGeneratedTechniques are genuine provider-generated technique outputs. Entries under locallyGeneratedFallback were generated locally from the brief after a provider failure; they are not model output and not validated strategic input. Prefer modelGeneratedTechniques. If fallback entries are retained, use them only as brief-grounded context. Never describe fallback content as model-generated.'

    const synthesis = await runWithAbort(controller.signal, () => generateJson<{ synthesizedInsight: string; creativeBreakthrough: string }>(
      taskContext,
      'Insight synthesis',
      `Synthesize these five lateral-thinking outputs into one coherent strategic insight and one original creative breakthrough: ${JSON.stringify(synthesisPayload)}. ${provenanceInstruction}\nReturn JSON with non-empty string fields synthesizedInsight and creativeBreakthrough.`,
      ['synthesizedInsight', 'creativeBreakthrough']
    ))

    const raw = { provocation, analogies, randomStimulus, oppositeThinking, constraintReversal, ...synthesis }

    const agentDebate = await runLateralOperationCheckpoint(
      taskContext,
      'insight.debate',
      'Creative debate',
      { raw, techniqueStatus },
      () => runWithAbort(controller.signal, () => runAgentDebate(raw, techniqueStatus, taskContext)),
      output => {
        if (!output?.voices?.length || !output.finalMasterpiece?.headline) {
          throw new OperationCheckpointError('CHECKPOINT_INTEGRITY_ERROR', 'Creative debate checkpoint output is incomplete.')
        }
        return output
      },
    )

    const mp = agentDebate.finalMasterpiece
    const visualConcept = {
      title: mp.headline,
      tagline: mp.tagline,
      coreIdea: mp.coreIdea,
      visualNotes: mp.visualNotes,
      emotionalArc: mp.emotionalTruth,
    }
    let visualPrompt: VisualPrompt
    let visualPromptStatus: LateralThinkingOutput['visualPromptStatus'] = 'provider'
    let visualPromptRecoveryReason: string | undefined
    let visualPromptFailureReason: string | undefined
    try {
      visualPrompt = await runLateralOperationCheckpoint(
        taskContext,
        'insight.visual-prompt',
        'Visual prompt',
        { visualConcept, language },
        () => runWithAbort(controller.signal, () => generateVisualPrompt(visualConcept, taskContext)),
        output => {
          if (!output?.midjourneyPrompt?.trim() || !output?.negativePrompt?.trim()) {
            throw new OperationCheckpointError('CHECKPOINT_INTEGRITY_ERROR', 'Visual prompt checkpoint output is incomplete.')
          }
          return output
        },
      )
    } catch (error) {
      if (controller.signal.aborted) throw createAbortError(controller.signal)
      const singleAttempt = taskContext.providerConfig?.executionPolicy === 'single-attempt'
      if (!singleAttempt && (!(error instanceof Error) || !error.message.startsWith('Visual prompt generation:'))) throw error
      const originalFailureReason = sanitizeFailureMessage(error, 'Visual prompt generation')
      if (singleAttempt) {
        visualPrompt = createVisualPrompt(
          'Cinematic advertising image guided by the supplied campaign visual notes and central idea; authentic human moment, natural lighting, realistic textures, clear composition, no text, no unsupported product features.',
        )
        visualPromptStatus = 'failed'
        visualPromptFailureReason = originalFailureReason
        console.warn(`Visual prompt generation failed under single-attempt policy; recovery provider call suppressed: ${originalFailureReason}`)
      } else {
        const recovered = await runWithAbort(controller.signal, () => recoverVisualPrompt(visualConcept, taskContext))
        visualPrompt = recovered.prompt
        visualPromptStatus = recovered.status
        visualPromptRecoveryReason = originalFailureReason
        if (recovered.status === 'fallback') {
          visualPromptFailureReason = [originalFailureReason, recovered.failureReason].filter(Boolean).join(' Recovery failed: ')
        }
      }
    }

    const output: LateralThinkingOutput = {
      ...raw,
      agentDebate,
      visualPrompt,
      visualPromptStatus,
      ...(visualPromptRecoveryReason ? { visualPromptRecoveryReason } : {}),
      ...(visualPromptFailureReason ? { visualPromptFailureReason } : {}),
      techniqueStatus,
      synthesisStatus: 'success',
      debateStatus: 'success',
    }
    const groundingViolations = reportGroundingViolations(taskContext.canonicalContext, output, 'Insight generation', groundingRunId(taskContext))
    if (groundingViolations.length) {
      throw new Error(`Insight generation: provider output violated strategic grounding: ${groundingViolations.join(', ')}.`)
    }
    return output
  } catch (error) {
    controller.abort(error)
    throw error
  } finally {
    parentSignal?.removeEventListener('abort', abortFromParent)
  }
}
