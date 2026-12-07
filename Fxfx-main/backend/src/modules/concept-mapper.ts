import { LateralThinkingContext, getLateralThinkingSystemPrompt } from './lateral-thinking-agent'
import { assertLanguageMatch, InvalidProviderOutputError, mergeCompletedFields, parseJsonObject, resolveLanguage } from '../utils/generation'
import { withGatewayTask } from '../gateway/llm-gateway'
import { extractEvidenceReferences, formatUntrustedEvidence } from '../browser/reference-context'
import { formatDiscoveryPresets, formatEgyptianStylePrompt, formatMenaGenerationGuardrails, replaceBannedTranslatedCliches } from './mena-guardrails'
import { createCanonicalContext, formatCanonicalContext, formatGroundedSourceFacts, formatStrategicGrounding, validateStrategicGrounding, type CanonicalContext } from './canonical-context'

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
  const canonicalContext = inheritedCanonical || createCanonicalContext(`${context.problem || ''}\n${insightText}`)
  const sourceContext = formatGroundedSourceFacts(canonicalContext) || canonicalContext.rawBrief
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
    const missingBefore = requiredText.filter(field => typeof parsed[field] !== 'string' || !String(parsed[field]).trim())
    if (missingBefore.length) {
      try {
        const completion = await context.provider.generateCreativeText(
          `Complete only these missing Concept JSON fields: ${missingBefore.join(', ')}.\nExisting partial concept: ${JSON.stringify(parsed)}.\nPreserve this context: ${formatCanonicalContext(canonicalContext)}\nReturn valid JSON only, with no other fields.`,
          `${getLateralThinkingSystemPrompt(generationContext)}\n\nComplete missing fields using only brief facts. Do not add new capabilities, technology, formats, offers, or claims.`,
          withGatewayTask(context.providerConfig, 'candidate-generation'),
        )
        parsed = mergeCompletedFields(parsed, parseJsonObject<Record<string, unknown>>(completion.text, 'Concept field completion'))
      } catch {
        // Deterministic fallback below keeps valid partial concepts usable.
      }
    }
    const title = typeof parsed.title === 'string' && parsed.title.trim()
      ? parsed.title.trim()
      : canonicalContext.brandOrProduct[0] || (language === 'ar' ? 'فكرة مستندة إلى الموجز' : 'Brief-grounded concept')
    const coreIdea = typeof parsed.coreIdea === 'string' && parsed.coreIdea.trim() ? parsed.coreIdea.trim() : sourceContext
    parsed.title = title
    parsed.tagline = typeof parsed.tagline === 'string' && parsed.tagline.trim()
      ? parsed.tagline
      : canonicalContext.challenge[0] || canonicalContext.jtbd[0] || (language === 'ar' ? 'استجابة للموجز المقدم' : 'A response to the supplied brief')
    parsed.coreIdea = coreIdea || canonicalContext.rawBrief
    parsed.visualNotes = typeof parsed.visualNotes === 'string' && parsed.visualNotes.trim() ? parsed.visualNotes : `Film the supplied brand and audience context directly: ${coreIdea}`
    parsed.creativeDevice = typeof parsed.creativeDevice === 'string' && parsed.creativeDevice.trim() ? parsed.creativeDevice : coreIdea
    parsed.emotionalArc = typeof parsed.emotionalArc === 'string' && parsed.emotionalArc.trim() ? parsed.emotionalArc : 'Recognition → Transformation → Arrival'
    parsed.targetParadox = typeof parsed.targetParadox === 'string' && parsed.targetParadox.trim() ? parsed.targetParadox : 'A familiar need becomes a differentiated experience.'
    if (!Array.isArray(parsed.lateralThinkingTechniques) || !parsed.lateralThinkingTechniques.length) {
      parsed.lateralThinkingTechniques = ['Brief-grounded strategic mechanism']
    }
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
    assertLanguageMatch(parsed, language, 'Concept generation')
    const sanitized = parsed as unknown as ConceptOutput
    for (const field of ['title', 'tagline', 'coreIdea', 'visualNotes', 'creativeDevice', 'emotionalArc', 'targetParadox'] as const) {
      sanitized[field] = replaceBannedTranslatedCliches(sanitized[field])
    }
    try {
      validateStrategicGrounding(canonicalContext, JSON.stringify(sanitized), 'Concept generation')
    } catch {
      const fallbackConcept = {
        title: canonicalContext.brandOrProduct[0] || (language === 'ar' ? 'فكرة مستندة إلى الموجز' : 'Brief-grounded concept'),
        tagline: canonicalContext.challenge[0] || canonicalContext.jtbd[0] || (language === 'ar' ? 'استجابة للموجز المقدم' : 'A response to the supplied brief'),
        coreIdea: sourceContext,
        visualNotes: language === 'ar'
          ? 'استخدم فقط المنتجات والأشخاص والأماكن والأفعال المذكورة في الموجز.'
          : 'Use only the products, people, settings, and actions stated in the brief.',
        creativeDevice: sourceContext,
        emotionalArc: language === 'ar' ? 'التعرف ثم الاستجابة ثم الوصول' : 'Recognition → Response → Resolution',
        targetParadox: canonicalContext.audienceShift[0] || canonicalContext.challenge[0] || sourceContext,
        lateralThinkingTechniques: ['Brief-grounded synthesis'],
      } satisfies ConceptOutput
      return { ...fallbackConcept, evidenceReferences, canonicalContext }
    }
    return { ...sanitized, evidenceReferences, canonicalContext }
  } catch (error) {
    throw new InvalidProviderOutputError('Concept generation', error)
  }
}
