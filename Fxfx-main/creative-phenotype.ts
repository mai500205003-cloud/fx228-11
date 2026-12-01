export const CREATIVE_PHENOTYPE_SCHEMA_VERSION = 'fx2-creative-phenotype-v1' as const

export type CreativePhenotypeNodeKind =
  | 'source_brief'
  | 'audience_tension'
  | 'product_benefit'
  | 'product_fact'
  | 'evidence_reference'
  | 'concept_mechanism'
  | 'audience_action'
  | 'brand_role'
  | 'emotional_transformation'
  | 'visual_execution'
  | 'production_constraint'

export type CreativePhenotypeRelation =
  | 'addresses'
  | 'reframes_as'
  | 'supports'
  | 'delivers'
  | 'invites'
  | 'transforms'
  | 'bounds'

export interface CreativePhenotypeNode {
  id: string
  kind: CreativePhenotypeNodeKind
  value: string
  sourceField: string
  immutable: true
}

export interface CreativePhenotypeRelationship {
  id: string
  sourceNodeId: string
  targetNodeId: string
  relation: CreativePhenotypeRelation
  mutable: boolean
}

export interface CreativePhenotypeConstraint {
  id: string
  rule: 'must-preserve' | 'must-not' | 'production'
  value: string
  sourceLine: string
}

export interface CreativePhenotypeGraph {
  schemaVersion: typeof CREATIVE_PHENOTYPE_SCHEMA_VERSION
  id: string
  runId: string
  sourceCandidateId: string
  nodes: CreativePhenotypeNode[]
  relationships: CreativePhenotypeRelationship[]
  constraints: CreativePhenotypeConstraint[]
  unavailableFields: string[]
}

export interface CreativePhenotypeSource {
  runId: string
  candidateId: string
  brief: string
  insight: string
  concept: {
    title?: unknown
    tagline?: unknown
    coreIdea?: unknown
    visualNotes?: unknown
    creativeDevice?: unknown
    emotionalArc?: unknown
    targetParadox?: unknown
    audienceAction?: unknown
    brandRole?: unknown
    evidenceReferences?: unknown
  }
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : ''
}

/** FNV-1a is used for reproducible trace IDs, not for security or integrity proofs. */
function stableHash(value: string): string {
  let hash = 0x811c9dc5
  for (let index = 0; index < value.length; index++) {
    hash ^= value.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}

function parseTaggedBriefRules(brief: string): Array<{ rule: CreativePhenotypeConstraint['rule']; value: string; sourceLine: string }> {
  const rules: Array<{ rule: CreativePhenotypeConstraint['rule']; value: string; sourceLine: string }> = []
  for (const sourceLine of brief.split(/\r?\n/)) {
    const line = sourceLine.trim()
    const match = line.match(/^(PRODUCT\s+FACT|FACT|MUST\s+PRESERVE|MUST\s+NOT|AVOID|CONSTRAINT)\s*:\s*(.+)$/i)
    if (!match) continue
    const prefix = match[1].toLocaleUpperCase().replace(/\s+/g, ' ')
    const value = match[2].trim()
    if (!value) continue
    const rule = ['PRODUCT FACT', 'FACT', 'MUST PRESERVE'].includes(prefix)
      ? 'must-preserve'
      : ['MUST NOT', 'AVOID'].includes(prefix) ? 'must-not' : 'production'
    rules.push({ rule, value, sourceLine: line })
  }
  return rules
}

function evidenceLabel(value: unknown): string {
  if (typeof value === 'string') return value.trim()
  if (value && typeof value === 'object') {
    const item = value as Record<string, unknown>
    return text(item.evidenceId) || text(item.sourceUrl) || text(item.id) || JSON.stringify(item)
  }
  return String(value ?? '').trim()
}

export function buildCreativePhenotype(source: CreativePhenotypeSource): CreativePhenotypeGraph {
  if (!text(source.runId) || !text(source.candidateId) || !text(source.brief)) {
    throw new Error('Creative Phenotype requires runId, candidateId, and a non-empty source brief.')
  }
  const concept = source.concept || {}
  const tension = text(concept.targetParadox) || text(source.insight)
  const benefit = text(concept.coreIdea)
  const mechanism = text(concept.creativeDevice)
  const emotionalTransformation = text(concept.emotionalArc)
  const visualExecution = text(concept.visualNotes)
  if (!tension || !benefit || !mechanism || !emotionalTransformation || !visualExecution) {
    throw new Error('Creative Phenotype needs a concept tension, benefit, mechanism, emotional arc, and visual execution.')
  }

  const graphId = `phenotype:${stableHash(`${source.runId}|${source.candidateId}`)}`
  const nodes: CreativePhenotypeNode[] = []
  const addNode = (kind: CreativePhenotypeNodeKind, value: string, sourceField: string, ordinal = 0): CreativePhenotypeNode => {
    const node: CreativePhenotypeNode = {
      id: `node:${kind}:${stableHash(`${source.runId}|${source.candidateId}|${kind}|${ordinal}|${value}`)}`,
      kind,
      value,
      sourceField,
      immutable: true,
    }
    nodes.push(node)
    return node
  }

  const sourceBrief = addNode('source_brief', text(source.brief), 'brief')
  const audienceTension = addNode('audience_tension', tension, concept.targetParadox ? 'concept.targetParadox' : 'insight.mainInsight')
  const productBenefit = addNode('product_benefit', benefit, 'concept.coreIdea')
  const conceptMechanism = addNode('concept_mechanism', mechanism, 'concept.creativeDevice')
  const emotionalNode = addNode('emotional_transformation', emotionalTransformation, 'concept.emotionalArc')
  const visualNode = addNode('visual_execution', visualExecution, 'concept.visualNotes')

  const tagline = text(concept.tagline)
  if (tagline) addNode('brand_role', tagline, 'concept.tagline')
  const explicitBrandRole = text(concept.brandRole)
  if (explicitBrandRole) addNode('brand_role', explicitBrandRole, 'concept.brandRole', 1)
  const audienceAction = text(concept.audienceAction)
  if (audienceAction) addNode('audience_action', audienceAction, 'concept.audienceAction')

  const evidenceReferences = Array.isArray(concept.evidenceReferences) ? concept.evidenceReferences : []
  evidenceReferences.forEach((reference, index) => {
    const label = evidenceLabel(reference)
    if (label) addNode('evidence_reference', label, `concept.evidenceReferences[${index}]`, index)
  })

  const constraints: CreativePhenotypeConstraint[] = []
  const parsedRules = parseTaggedBriefRules(source.brief)
  parsedRules.forEach((rule, index) => {
    const id = `constraint:${stableHash(`${source.runId}|${source.candidateId}|${index}|${rule.rule}|${rule.value}`)}`
    constraints.push({ id, ...rule })
    if (rule.rule === 'must-preserve') addNode('product_fact', rule.value, `brief.rule[${index}]`, index)
    else addNode('production_constraint', rule.value, `brief.rule[${index}]`, index)
  })

  const unavailableFields: string[] = []
  if (!audienceAction) unavailableFields.push('audienceAction')
  if (!explicitBrandRole && !tagline) unavailableFields.push('brandRole')
  if (!evidenceReferences.length) unavailableFields.push('evidenceReferences')

  const relationship = (name: string, sourceNodeId: string, targetNodeId: string, relation: CreativePhenotypeRelation, mutable = false): CreativePhenotypeRelationship => ({
    id: `edge:${stableHash(`${source.runId}|${source.candidateId}|${name}`)}`,
    sourceNodeId,
    targetNodeId,
    relation,
    mutable,
  })
  const relationships: CreativePhenotypeRelationship[] = [
    relationship('tension-mechanism', audienceTension.id, conceptMechanism.id, 'addresses', true),
    relationship('benefit-emotion', productBenefit.id, emotionalNode.id, 'delivers'),
    relationship('mechanism-visual', conceptMechanism.id, visualNode.id, 'invites'),
  ]
  const actionNode = nodes.find(node => node.kind === 'audience_action')
  if (actionNode) relationships.push(relationship('mechanism-action', conceptMechanism.id, actionNode.id, 'invites'))
  relationships.push(relationship('action-emotion', actionNode?.id || sourceBrief.id, emotionalNode.id, actionNode ? 'transforms' : 'supports'))
  for (const node of nodes.filter(item => item.kind === 'evidence_reference')) {
    relationships.push(relationship(`evidence-${node.id}-benefit`, node.id, productBenefit.id, 'supports'))
  }
  for (const node of nodes.filter(item => item.kind === 'production_constraint')) {
    relationships.push(relationship(`constraint-${node.id}-visual`, node.id, visualNode.id, 'bounds'))
  }

  const graph: CreativePhenotypeGraph = {
    schemaVersion: CREATIVE_PHENOTYPE_SCHEMA_VERSION,
    id: graphId,
    runId: source.runId,
    sourceCandidateId: source.candidateId,
    nodes,
    relationships,
    constraints,
    unavailableFields,
  }
  validateCreativePhenotype(graph)
  return graph
}

export function validateCreativePhenotype(value: unknown): asserts value is CreativePhenotypeGraph {
  if (!value || typeof value !== 'object') throw new Error('Creative Phenotype must be an object.')
  const graph = value as Partial<CreativePhenotypeGraph>
  if (graph.schemaVersion !== CREATIVE_PHENOTYPE_SCHEMA_VERSION) throw new Error('Creative Phenotype schemaVersion is unsupported.')
  if (!text(graph.id) || !text(graph.runId) || !text(graph.sourceCandidateId)) throw new Error('Creative Phenotype requires stable graph, run, and candidate IDs.')
  if (!Array.isArray(graph.nodes) || !graph.nodes.length) throw new Error('Creative Phenotype requires nodes.')
  if (!Array.isArray(graph.relationships) || !graph.relationships.length) throw new Error('Creative Phenotype requires relationships.')
  if (!Array.isArray(graph.constraints) || !Array.isArray(graph.unavailableFields)) throw new Error('Creative Phenotype requires constraints and unavailableFields arrays.')

  const nodeIds = new Set<string>()
  for (const node of graph.nodes) {
    if (!node || !text(node.id) || nodeIds.has(node.id) || !text(node.kind) || !text(node.value) || !text(node.sourceField) || node.immutable !== true) {
      throw new Error('Creative Phenotype node is invalid or has a duplicate ID.')
    }
    nodeIds.add(node.id)
  }
  const edgeIds = new Set<string>()
  for (const edge of graph.relationships) {
    if (!edge || !text(edge.id) || edgeIds.has(edge.id) || !nodeIds.has(edge.sourceNodeId) || !nodeIds.has(edge.targetNodeId) || !text(edge.relation) || typeof edge.mutable !== 'boolean') {
      throw new Error('Creative Phenotype relationship is invalid, duplicated, or points to a missing node.')
    }
    edgeIds.add(edge.id)
  }
  const constraintIds = new Set<string>()
  for (const constraint of graph.constraints) {
    if (!constraint || !text(constraint.id) || constraintIds.has(constraint.id) || !text(constraint.value) || !text(constraint.sourceLine) || !['must-preserve', 'must-not', 'production'].includes(constraint.rule)) {
      throw new Error('Creative Phenotype constraint is invalid or duplicated.')
    }
    constraintIds.add(constraint.id)
  }
  if (graph.unavailableFields.some(field => typeof field !== 'string' || !field.trim())) throw new Error('Creative Phenotype unavailableFields contains an invalid value.')
}

export function immutablePhenotypeState(graph: CreativePhenotypeGraph): string {
  return JSON.stringify({
    id: graph.id,
    runId: graph.runId,
    sourceCandidateId: graph.sourceCandidateId,
    nodes: [...graph.nodes].sort((a, b) => a.id.localeCompare(b.id)),
    constraints: [...graph.constraints].sort((a, b) => a.id.localeCompare(b.id)),
    unavailableFields: [...graph.unavailableFields].sort(),
  })
}
