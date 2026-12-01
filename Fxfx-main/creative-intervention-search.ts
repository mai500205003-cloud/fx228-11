import {
  buildCreativePhenotype,
  immutablePhenotypeState,
  validateCreativePhenotype,
  type CreativePhenotypeGraph,
  type CreativePhenotypeSource,
  type CreativePhenotypeRelationship,
} from './creative-phenotype'

export interface CreativeInterventionRecord {
  id: string
  kind: 'relationship-reframe-v1'
  relationshipId: string
  sourceNodeId: string
  targetNodeId: string
  fromRelation: 'addresses'
  toRelation: 'reframes_as'
  seed: string
}

export interface CreativeInterventionApplication {
  status: 'applied' | 'no-eligible-relationship'
  originalGraph: CreativePhenotypeGraph
  resultingGraph?: CreativePhenotypeGraph
  intervention?: CreativeInterventionRecord
  changedRelationship?: {
    relationshipId: string
    sourceNodeId: string
    targetNodeId: string
    fromRelation: string
    toRelation: string
  }
}

export interface CreativeInterventionValidation {
  graphValid: boolean
  exactlyOneRelationshipChanged: boolean
  graphFactsAndConstraintsPreserved: boolean
  mandatoryFactsPresentInRenderedConcept: boolean
  prohibitedLiteralsAbsent: boolean
  conceptComplete: boolean
  accepted: boolean
  checkedMandatoryFactCount: number
  issues: string[]
  limitations: string[]
}

export interface CreativeInterventionExperiment {
  status: 'accepted' | 'rejected' | 'no-eligible-relationship' | 'render-failed' | 'failed'
  runId: string
  sourceCandidateId: string
  originalGraph?: CreativePhenotypeGraph
  changedRelationship?: CreativeInterventionApplication['changedRelationship']
  intervention?: CreativeInterventionRecord
  resultingGraph?: CreativePhenotypeGraph
  renderedConcept?: Record<string, unknown>
  validation?: CreativeInterventionValidation
  message?: string
}

export interface CreativeInterventionRenderInput {
  source: CreativePhenotypeSource
  originalGraph: CreativePhenotypeGraph
  resultingGraph: CreativePhenotypeGraph
  intervention: CreativeInterventionRecord
  prompt: string
}

export interface CreativeInterventionSearchInput {
  source: CreativePhenotypeSource
  seed: string
  renderConcept: (input: CreativeInterventionRenderInput) => Promise<unknown>
  graph?: CreativePhenotypeGraph
}

function stableHash(value: string): number {
  let hash = 0x811c9dc5
  for (let index = 0; index < value.length; index++) {
    hash ^= value.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193)
  }
  return hash >>> 0
}

function cloneGraph(graph: CreativePhenotypeGraph): CreativePhenotypeGraph {
  return {
    ...graph,
    nodes: graph.nodes.map(node => ({ ...node })),
    relationships: graph.relationships.map(edge => ({ ...edge })),
    constraints: graph.constraints.map(constraint => ({ ...constraint })),
    unavailableFields: [...graph.unavailableFields],
  }
}

function eligibleRelationships(graph: CreativePhenotypeGraph): CreativePhenotypeRelationship[] {
  const nodeById = new Map(graph.nodes.map(node => [node.id, node] as const))
  return graph.relationships.filter(edge => {
    const source = nodeById.get(edge.sourceNodeId)
    const target = nodeById.get(edge.targetNodeId)
    return edge.mutable && edge.relation === 'addresses' && source?.kind === 'audience_tension' && target?.kind === 'concept_mechanism'
  }).sort((a, b) => a.id.localeCompare(b.id))
}

function assertExactlyOneRelationshipChanged(before: CreativePhenotypeGraph, after: CreativePhenotypeGraph): boolean {
  if (immutablePhenotypeState(before) !== immutablePhenotypeState(after)) return false
  if (before.relationships.length !== after.relationships.length) return false
  const afterById = new Map(after.relationships.map(edge => [edge.id, edge] as const))
  const changed = before.relationships.filter(edge => {
    const next = afterById.get(edge.id)
    return !next || edge.relation !== next.relation || edge.sourceNodeId !== next.sourceNodeId || edge.targetNodeId !== next.targetNodeId || edge.mutable !== next.mutable
  })
  if (changed.length !== 1) return false
  const prior = changed[0]
  const next = afterById.get(prior.id)
  return Boolean(next && prior.relation === 'addresses' && next.relation === 'reframes_as'
    && prior.sourceNodeId === next.sourceNodeId && prior.targetNodeId === next.targetNodeId
    && prior.mutable === true && next.mutable === false)
}

/** Deterministic structural step. It does not call or depend on an LLM renderer. */
export function applyCreativeIntervention(graph: CreativePhenotypeGraph, seed: string): CreativeInterventionApplication {
  validateCreativePhenotype(graph)
  const originalGraph = cloneGraph(graph)
  const eligible = eligibleRelationships(originalGraph)
  if (!eligible.length) return { status: 'no-eligible-relationship', originalGraph }
  const chosen = eligible[stableHash(`${graph.id}|${seed}`) % eligible.length]
  const resultingGraph = cloneGraph(originalGraph)
  const selected = resultingGraph.relationships.find(edge => edge.id === chosen.id)
  if (!selected) throw new Error('Selected relationship disappeared from the copied graph.')
  selected.relation = 'reframes_as'
  selected.mutable = false
  const intervention: CreativeInterventionRecord = {
    id: `intervention:${stableHash(`${graph.id}|${seed}|${chosen.id}|relationship-reframe-v1`).toString(16).padStart(8, '0')}`,
    kind: 'relationship-reframe-v1',
    relationshipId: chosen.id,
    sourceNodeId: chosen.sourceNodeId,
    targetNodeId: chosen.targetNodeId,
    fromRelation: 'addresses',
    toRelation: 'reframes_as',
    seed,
  }
  const changedRelationship = {
    relationshipId: chosen.id,
    sourceNodeId: chosen.sourceNodeId,
    targetNodeId: chosen.targetNodeId,
    fromRelation: intervention.fromRelation,
    toRelation: intervention.toRelation,
  }
  if (!assertExactlyOneRelationshipChanged(originalGraph, resultingGraph)) {
    throw new Error('The deterministic structural intervention failed its single-edge invariant.')
  }
  return { status: 'applied', originalGraph, resultingGraph, intervention, changedRelationship }
}

function makeRenderPrompt(input: {
  source: CreativePhenotypeSource
  originalGraph: CreativePhenotypeGraph
  resultingGraph: CreativePhenotypeGraph
  intervention: CreativeInterventionRecord
}): string {
  return [
    'EXPERIMENTAL CREATIVE INTERVENTION: render a readable advertising concept from the supplied modified graph.',
    'The graph operation is fixed: the audience-tension -> concept-mechanism relationship changed from addresses to reframes_as. Preserve every node value, explicit product fact, evidence reference, and production constraint. Do not add product promises or factual claims that are absent from the source brief.',
    'This is not a request to merely rephrase the original concept. Make the causal/strategic role of the changed relationship visible in the concept while keeping the original nodes intact.',
    `SOURCE_BRIEF_JSON=${JSON.stringify(input.source.brief)}`,
    `SOURCE_INSIGHT_JSON=${JSON.stringify(input.source.insight)}`,
    `ORIGINAL_GRAPH_JSON=${JSON.stringify(input.originalGraph)}`,
    `INTERVENTION_JSON=${JSON.stringify(input.intervention)}`,
    `MODIFIED_GRAPH_JSON=${JSON.stringify(input.resultingGraph)}`,
    'Return the existing concept schema: title, tagline, coreIdea, visualNotes, creativeDevice, emotionalArc, targetParadox, and lateralThinkingTechniques.',
  ].join('\n\n')
}

function normalizeText(value: string): string {
  return value.toLocaleLowerCase().replace(/\s+/g, ' ').trim()
}

function conceptText(value: unknown): { complete: boolean; text: string; concept?: Record<string, unknown> } {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { complete: false, text: '' }
  const concept = value as Record<string, unknown>
  const requiredTextFields = ['title', 'tagline', 'coreIdea', 'visualNotes', 'creativeDevice', 'emotionalArc', 'targetParadox']
  const fieldsValid = requiredTextFields.every(field => typeof concept[field] === 'string' && Boolean((concept[field] as string).trim()))
  const techniquesValid = Array.isArray(concept.lateralThinkingTechniques)
    && concept.lateralThinkingTechniques.length > 0
    && concept.lateralThinkingTechniques.every(item => typeof item === 'string' && item.trim())
  const textFields = [
    ...requiredTextFields.map(field => concept[field]),
    ...(Array.isArray(concept.lateralThinkingTechniques) ? concept.lateralThinkingTechniques : []),
  ].filter((item): item is string => typeof item === 'string')
  return { complete: fieldsValid && techniquesValid, text: normalizeText(textFields.join(' ')), concept }
}

function validateRenderedOutput(
  originalGraph: CreativePhenotypeGraph,
  resultingGraph: CreativePhenotypeGraph,
  rendered: unknown,
): CreativeInterventionValidation {
  const issues: string[] = []
  let graphValid = true
  try {
    validateCreativePhenotype(originalGraph)
    validateCreativePhenotype(resultingGraph)
  } catch {
    graphValid = false
    issues.push('Original or resulting phenotype graph failed structural validation.')
  }
  const exactlyOneRelationshipChanged = graphValid && assertExactlyOneRelationshipChanged(originalGraph, resultingGraph)
  if (!exactlyOneRelationshipChanged) issues.push('The intervention did not change exactly one eligible relationship while preserving all nodes and constraints.')
  const graphFactsAndConstraintsPreserved = graphValid && immutablePhenotypeState(originalGraph) === immutablePhenotypeState(resultingGraph)
  if (!graphFactsAndConstraintsPreserved) issues.push('Immutable concept nodes, source brief, or constraints changed.')

  const concept = conceptText(rendered)
  if (!concept.complete) issues.push('Rendered concept is missing one or more required non-empty concept fields.')
  const mandatoryFacts = resultingGraph.constraints.filter(constraint => constraint.rule === 'must-preserve')
  const mandatoryFactsPresentInRenderedConcept = mandatoryFacts.every(fact => concept.text.includes(normalizeText(fact.value)))
  if (!mandatoryFactsPresentInRenderedConcept) issues.push('At least one explicit FACT:/PRODUCT FACT:/MUST PRESERVE: literal is absent from the rendered concept.')
  const prohibitedLiterals = resultingGraph.constraints.filter(constraint => constraint.rule === 'must-not')
  const prohibitedLiteralsAbsent = prohibitedLiterals.every(rule => !concept.text.includes(normalizeText(rule.value)))
  if (!prohibitedLiteralsAbsent) issues.push('A literal marked MUST NOT:/AVOID: appears in the rendered concept.')
  const accepted = graphValid && exactlyOneRelationshipChanged && graphFactsAndConstraintsPreserved
    && concept.complete && mandatoryFactsPresentInRenderedConcept && prohibitedLiteralsAbsent
  return {
    graphValid,
    exactlyOneRelationshipChanged,
    graphFactsAndConstraintsPreserved,
    mandatoryFactsPresentInRenderedConcept,
    prohibitedLiteralsAbsent,
    conceptComplete: concept.complete,
    accepted,
    checkedMandatoryFactCount: mandatoryFacts.length,
    issues,
    limitations: [
      'Literal fact and prohibition checks do not establish semantic truth, cultural suitability, or compliance with untagged free-text constraints; human review is still required.',
      ...(mandatoryFacts.length === 0 ? ['No explicit FACT:, PRODUCT FACT:, or MUST PRESERVE: line was available for an automated fact-preservation check.'] : []),
    ],
  }
}

export function isCreativeInterventionEnabled(value?: string): boolean {
  return typeof value === 'string' && value.trim().toLocaleLowerCase() === 'true'
}

export async function runCreativeInterventionSearch(input: CreativeInterventionSearchInput): Promise<CreativeInterventionExperiment> {
  const sourceGraph = input.graph ? cloneGraph(input.graph) : buildCreativePhenotype(input.source)
  validateCreativePhenotype(sourceGraph)
  if (sourceGraph.runId !== input.source.runId || sourceGraph.sourceCandidateId !== input.source.candidateId) {
    throw new Error('Creative Phenotype source does not match the experiment run and candidate IDs.')
  }
  const application = applyCreativeIntervention(sourceGraph, input.seed)
  if (application.status === 'no-eligible-relationship') {
    return {
      status: 'no-eligible-relationship',
      runId: input.source.runId,
      sourceCandidateId: input.source.candidateId,
      originalGraph: application.originalGraph,
      message: 'No mutable audience-tension to concept-mechanism relationship was available; no concept was rendered.',
    }
  }
  const { originalGraph, resultingGraph, intervention, changedRelationship } = application

  let rendered: unknown
  try {
    rendered = await input.renderConcept({
      source: input.source,
      originalGraph,
      resultingGraph: resultingGraph!,
      intervention: intervention!,
      prompt: makeRenderPrompt({ source: input.source, originalGraph, resultingGraph: resultingGraph!, intervention: intervention! }),
    })
  } catch {
    return {
      status: 'render-failed', runId: input.source.runId, sourceCandidateId: input.source.candidateId,
      originalGraph, resultingGraph, intervention, changedRelationship,
      message: 'Concept rendering failed; the production generation pipeline remains unaffected.',
    }
  }

  const validation = validateRenderedOutput(originalGraph, resultingGraph!, rendered)
  return {
    status: validation.accepted ? 'accepted' : 'rejected',
    runId: input.source.runId,
    sourceCandidateId: input.source.candidateId,
    originalGraph,
    changedRelationship,
    intervention,
    resultingGraph,
    ...(validation.conceptComplete && rendered && typeof rendered === 'object' && !Array.isArray(rendered)
      ? { renderedConcept: rendered as Record<string, unknown> }
      : {}),
    validation,
    message: validation.accepted
      ? 'Shadow experiment passed deterministic graph and literal-output checks; human review is still required.'
      : 'Shadow experiment was rejected by deterministic validation; the production selection was not changed.',
  }
}
