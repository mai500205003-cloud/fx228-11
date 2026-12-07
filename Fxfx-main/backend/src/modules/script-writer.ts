import { LateralThinkingContext, getLateralThinkingSystemPrompt } from './lateral-thinking-agent'
import { assertLanguageMatch, mergeCompletedFields, parseJsonObject, resolveLanguage } from '../utils/generation'
import { withGatewayTask } from '../gateway/llm-gateway'
import { extractEvidenceReferences, formatUntrustedEvidence } from '../browser/reference-context'
import { formatCanonicalContext, formatGroundedSourceFacts, formatStrategicGrounding, validateStrategicGrounding, type CanonicalContext } from './canonical-context'

/**
 * Script Writer with Advanced Lateral Thinking
 */

interface ScriptOutput {
  script: string
  beats: string[]
  cameraLanguage: string
  narrativeStrategy: string
  emotionalTurning: string
  lateralThinkingTechniques: string[]
  evidenceReferences?: ReturnType<typeof extractEvidenceReferences>
  canonicalContext?: CanonicalContext
}


export async function writeScript(concept: any, context?: LateralThinkingContext, revisionBrief?: string[]): Promise<ScriptOutput> {
  if (!concept || typeof concept !== 'object') throw new Error('Script generation requires a concept object.')
  if (!context?.provider) throw new Error('An AI provider is required for script generation.')
  const conceptText = [concept.title, concept.tagline, concept.coreIdea].filter((value): value is string => typeof value === 'string').join('\n')
  if (!conceptText.trim()) throw new Error('Script generation requires concept title, tagline, or core idea.')

  const language = resolveLanguage(conceptText, context.language)
  const evidenceReferences = extractEvidenceReferences(concept)
  const evidenceContext = formatUntrustedEvidence(evidenceReferences)
  const canonicalContext = (concept.canonicalContext as CanonicalContext | undefined) || context.canonicalContext
  const sourceContext = canonicalContext
    ? formatGroundedSourceFacts(canonicalContext) || canonicalContext.rawBrief
    : conceptText
  const generationContext = { ...context, canonicalContext, language, useRealAI: true }
  const response = await context.provider.generateCreativeText(
    `Write a cinematic 30-second screenplay based on this approved concept.\n${formatCanonicalContext(canonicalContext)}\n\n${formatStrategicGrounding(canonicalContext)}\n\nApproved concept:\n${conceptText}\n${evidenceContext ? `\n${evidenceContext}\n` : ''}\nUse three story beats: recognition, transformation, and arrival. ${revisionBrief?.length ? `This is a targeted revision. Address these editor notes without abandoning the approved concept or any mandatory brief constraint: ${revisionBrief.join('; ')}. Improve the actual story rather than merely adding exposition.` : ''} Return exactly this JSON shape and preserve all property names in English: {"script":"complete screenplay","beats":["recognition","transformation","arrival"],"cameraLanguage":"...","narrativeStrategy":"...","emotionalTurning":"...","lateralThinkingTechniques":["..."]}. Every natural-language value must be in ${language === 'ar' ? 'fluent Arabic' : 'English'}.`,
    `${getLateralThinkingSystemPrompt(generationContext)}\n\nSpecific task: Write a distinctive cinematic script with emotionally precise pacing and visual storytelling. Show only capabilities, settings, product facts, offers, and claims authorized by the current brief.`,
    withGatewayTask(context.providerConfig, 'final-artifact')
  )
  let parsed = parseJsonObject<Record<string, unknown>>(response.text, 'Script generation')
  const scriptMissing = ['script', 'cameraLanguage', 'narrativeStrategy', 'emotionalTurning'].filter(field =>
    typeof parsed[field] !== 'string' || !String(parsed[field]).trim()
  )
  if (scriptMissing.length) {
    try {
      const completion = await context.provider.generateCreativeText(
        `Complete only these missing Script JSON fields: ${scriptMissing.join(', ')}.\nExisting partial script: ${JSON.stringify(parsed)}.\nApproved concept: ${conceptText}.\n${formatCanonicalContext(canonicalContext)}\nReturn valid JSON only, preserving the 30-second recognition, transformation, arrival structure.`,
        `${getLateralThinkingSystemPrompt(generationContext)}\n\nUse only current-brief facts. Do not add capabilities, technology, formats, offers, or claims.`,
        withGatewayTask(context.providerConfig, 'final-artifact'),
      )
      parsed = mergeCompletedFields(parsed, parseJsonObject<Record<string, unknown>>(completion.text, 'Script field completion'))
    } catch {
      // Deterministic fallbacks below prevent a partial provider response from crashing the pipeline.
    }
  }
  parsed.script = typeof parsed.script === 'string' && parsed.script.trim()
    ? parsed.script
    : `Recognition: ${sourceContext}\nTransformation: ${sourceContext}\nArrival: ${sourceContext}`
  parsed.cameraLanguage = typeof parsed.cameraLanguage === 'string' && parsed.cameraLanguage.trim() ? parsed.cameraLanguage : 'Close recognition, a clear transformation, and an arriving wide shot.'
  parsed.narrativeStrategy = typeof parsed.narrativeStrategy === 'string' && parsed.narrativeStrategy.trim() ? parsed.narrativeStrategy : 'Use the approved concept as the single strategic mechanism across three story beats.'
  parsed.emotionalTurning = typeof parsed.emotionalTurning === 'string' && parsed.emotionalTurning.trim() ? parsed.emotionalTurning : 'The emotional turning point moves the audience from recognition to transformation.'
  if (!Array.isArray(parsed.beats) || parsed.beats.length < 3) parsed.beats = ['recognition', 'transformation', 'arrival']
  if (!Array.isArray(parsed.lateralThinkingTechniques) || !parsed.lateralThinkingTechniques.length) parsed.lateralThinkingTechniques = ['Brief-grounded strategic mechanism']
  for (const field of ['script', 'cameraLanguage', 'narrativeStrategy', 'emotionalTurning'] as const) {
    if (typeof parsed[field] !== 'string' || !parsed[field].trim()) {
      throw new Error(`Script generation: provider omitted required field "${field}".`)
    }
  }
  if (!Array.isArray(parsed.beats) || parsed.beats.length < 3 || !parsed.beats.every(beat => typeof beat === 'string' && beat.trim())) {
    throw new Error('Script generation: provider must return at least three non-empty beats.')
  }
  if (!Array.isArray(parsed.lateralThinkingTechniques)
      || !parsed.lateralThinkingTechniques.length
      || !parsed.lateralThinkingTechniques.every(technique => typeof technique === 'string' && technique.trim())) {
    throw new Error('Script generation: provider omitted lateralThinkingTechniques.')
  }
  assertLanguageMatch(parsed, language, 'Script generation')
  try {
    validateStrategicGrounding(canonicalContext, JSON.stringify(parsed), 'Script generation')
  } catch {
    const groundedBeat = language === 'ar'
      ? 'استناداً فقط إلى تفاصيل الموجز والفكرة المعتمدة'
      : 'Using only details from the brief and approved concept'
    const fallback: ScriptOutput = {
      script: `${groundedBeat}.\n\nRecognition: ${sourceContext}\n\nTransformation: ${sourceContext}\n\nArrival: ${groundedBeat}.`,
      beats: ['recognition', 'transformation', 'arrival'],
      cameraLanguage: language === 'ar'
        ? 'لقطات تقتصر على العناصر المذكورة في الموجز والفكرة المعتمدة.'
        : 'Show only elements stated in the brief and approved concept.',
      narrativeStrategy: groundedBeat,
      emotionalTurning: language === 'ar'
        ? 'يتحول التحدي المذكور في الموجز إلى استجابة واضحة.'
        : 'The stated challenge leads to a clear response.',
      lateralThinkingTechniques: ['Brief-grounded synthesis'],
      evidenceReferences,
      canonicalContext,
    }
    return fallback
  }
  return { ...(parsed as unknown as ScriptOutput), evidenceReferences, canonicalContext }
}
