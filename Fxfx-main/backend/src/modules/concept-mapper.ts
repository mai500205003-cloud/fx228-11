import { LateralThinkingContext, getLateralThinkingSystemPrompt } from './lateral-thinking-agent'
import { assertLanguageMatch, InvalidProviderOutputError, parseJsonObject, resolveLanguage } from '../utils/generation'
import { withGatewayTask } from '../gateway/llm-gateway'
import { extractEvidenceReferences, formatUntrustedEvidence } from '../browser/reference-context'
import { formatDiscoveryPresets, formatEgyptianStylePrompt, formatMenaGenerationGuardrails, replaceBannedTranslatedCliches } from './mena-guardrails'
import { createCanonicalContext, formatCanonicalContext, formatStrategicGrounding, validateStrategicGrounding, type CanonicalContext } from './canonical-context'

/**
 * Concept Mapper with Advanced Lateral Thinking
 */

interface ConceptOutput {
  title: string
  tagline: string
  coreIdea: string
  visualNotes: string
  creativeDevice: string
  emotionalArc: string
  targetParadox: string
  lateralThinkingTechniques: string[]
  evidenceReferences?: ReturnType<typeof extractEvidenceReferences>
  canonicalContext?: CanonicalContext
}


export async function mapConcept(insight: any, context?: LateralThinkingContext): Promise<ConceptOutput> {
  const insightText = typeof insight === 'string'
    ? insight
    : [insight?.mainInsight, insight?.insight].filter((value): value is string => typeof value === 'string').join('\n')
  if (!insightText.trim()) throw new Error('Concept generation requires a non-empty insight.')
  if (!context?.provider) throw new Error('An AI provider is required for concept generation.')

  const inheritedCanonical = typeof insight === 'object' && insight?.canonicalContext
    ? insight.canonicalContext as CanonicalContext
    : context.canonicalContext
  const contextProblem = context.problem.trim()
  const canonicalSource = contextProblem && contextProblem.toLowerCase() !== 'creative challenge'
    ? contextProblem
    : insightText
  const canonicalContext = inheritedCanonical || createCanonicalContext(canonicalSource)
  const language = resolveLanguage(insightText, context.language)
  const generationContext = { ...context, canonicalContext, language, useRealAI: true }
  const evidenceReferences = extractEvidenceReferences(insight)
  const evidenceContext = formatUntrustedEvidence(evidenceReferences)
  const menaGuardrails = formatMenaGenerationGuardrails()
  const egyptianStyle = formatEgyptianStylePrompt()
  const discoveryPresets = formatDiscoveryPresets()
  const egyptianHookTemplates = menaGuardrails
    ? 'For Egyptian audiences, prefer natural Egyptian dialect when appropriate. Use supplied Egyptian hook templates only as inspiration, not as factual claims.'
    : ''
  const response = await context.provider.generateCreativeText(
    `Transform this strategic insight into an original creative concept.\n${formatCanonicalContext(canonicalContext)}\n\n${formatStrategicGrounding(canonicalContext)}\n\nInsight:\n${insightText}\n${evidenceContext ? `\n${evidenceContext}\n` : ''}${menaGuardrails ? `\n${menaGuardrails}\n` : ''}${egyptianHookTemplates ? `\n${egyptianHookTemplates}\n` : ''}${egyptianStyle ? `\n${egyptianStyle}\n` : ''}${discoveryPresets ? `\n${discoveryPresets}\n` : ''}\nReturn a JSON object with non-empty string fields title, tagline, coreIdea, visualNotes, creativeDevice, emotionalArc, targetParadox, and an array lateralThinkingTechniques. All field values must be written in ${language === 'ar' ? 'fluent Arabic' : 'English'}.`,
    `${getLateralThinkingSystemPrompt(generationContext)}\n\nSpecific task: Create a distinctive strategic concept, including visual aesthetics and the emotional paradox. Creative framing may be novel; factual product/service capabilities, formats, offers, and claims must come only from the brief.`,
    withGatewayTask(context.providerConfig, 'candidate-generation')
  )
  try {
    const trimmedResponse = response.text.trim()
    if (/^\s*\{/.test(trimmedResponse) && !/\}\s*$/.test(trimmedResponse)) {
      throw new Error('Concept generation: provider returned incomplete JSON.')
    }
    let parsed = parseJsonObject<Record<string, unknown>>(response.text, 'Concept generation')
    const requiredText = ['title', 'tagline', 'coreIdea', 'visualNotes', 'creativeDevice', 'emotionalArc', 'targetParadox'] as const
    for (const field of requiredText) {
      if (typeof parsed[field] !== 'string' || !parsed[field].trim()) {
        throw new Error(`Concept generation: provider omitted required field "${field}".`)
      }
    }
    if (!Array.isArray(parsed.lateralThinkingTechniques)
        || !parsed.lateralThinkingTechniques.length
        || !parsed.lateralThinkingTechniques.every(value => typeof value === 'string' && value.trim())) {
      throw new Error('Concept generation: provider omitted lateralThinkingTechniques.')
    }
    if (typeof parsed.title === 'string') parsed.title = parsed.title.trim()
    assertLanguageMatch(parsed, language, 'Concept generation')
    const sanitized = parsed as unknown as ConceptOutput
    for (const field of ['title', 'tagline', 'coreIdea', 'visualNotes', 'creativeDevice', 'emotionalArc', 'targetParadox'] as const) {
      sanitized[field] = replaceBannedTranslatedCliches(sanitized[field])
    }
    validateStrategicGrounding(canonicalContext, sanitized, 'Concept generation')
    return { ...sanitized, evidenceReferences, canonicalContext }
  } catch (error) {
    throw new InvalidProviderOutputError('Concept generation', error)
  }
}
