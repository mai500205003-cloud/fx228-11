'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const { examples } = require('./fixtures/creative-intervention-examples.json')
const {
  buildCreativePhenotype,
  validateCreativePhenotype,
} = require('../dist/modules/creative-phenotype.js')
const {
  applyCreativeIntervention,
  isCreativeInterventionEnabled,
  runCreativeInterventionSearch,
} = require('../dist/modules/creative-intervention-search.js')

const source = {
  runId: 'fixture-run-001',
  candidateId: 'fixture-candidate-001',
  brief: [
    'FACT: تنبيه استهلاك مجاني عند 80% من الباقة',
    'CONSTRAINT: مشهد واحد وممثلان',
    'MUST NOT: تغطية مضمونة',
  ].join('\n'),
  insight: 'الجمهور يريد الاطمئنان من دون متابعة مستمرة.',
  concept: {
    title: 'العداد الهادئ',
    tagline: 'خلي بالك من باقتك بهدوء',
    coreIdea: 'إظهار استهلاك الباقة قبل أن يفاجئ المستخدم.',
    visualNotes: 'طالبة تنظر إلى هاتفها أثناء انتظار الحافلة.',
    creativeDevice: 'مؤشر بصري يتحول من غامض إلى واضح.',
    emotionalArc: 'من القلق إلى الاطمئنان.',
    targetParadox: 'الطلبة يريدون الاتصال طوال اليوم لكن لا يريدون مراقبة الباقة.',
    evidenceReferences: [],
  },
}

function fixtureRender(overrides = {}) {
  return {
    title: 'التنبيه في وقته',
    tagline: 'خلي بالك من باقتك بهدوء',
    coreIdea: 'تنبيه استهلاك مجاني عند 80% من الباقة يظهر قبل نهاية اليوم.',
    visualNotes: 'طالبة ترى التنبيه في محطة الحافلة؛ موقع تصوير واحد وممثلان.',
    creativeDevice: 'يتحول التوتر من متابعة مستمرة إلى لحظة وضوح واحدة.',
    emotionalArc: 'من القلق إلى الاطمئنان.',
    targetParadox: 'الطلبة يريدون الاتصال طوال اليوم لكن لا يريدون مراقبة الباقة.',
    lateralThinkingTechniques: ['relationship-reframe-v1'],
    ...overrides,
  }
}

test('phenotype construction is stable, explicit, and retains source facts and constraints', () => {
  const graph = buildCreativePhenotype(source)
  const repeated = buildCreativePhenotype(source)
  assert.deepEqual(graph, repeated)
  assert.equal(graph.schemaVersion, 'fx2-creative-phenotype-v1')
  assert.ok(graph.nodes.some(node => node.kind === 'audience_tension'))
  assert.ok(graph.nodes.some(node => node.kind === 'product_benefit'))
  assert.ok(graph.nodes.some(node => node.kind === 'concept_mechanism'))
  assert.ok(graph.nodes.some(node => node.kind === 'emotional_transformation'))
  assert.ok(graph.nodes.some(node => node.kind === 'product_fact' && node.value === 'تنبيه استهلاك مجاني عند 80% من الباقة'))
  assert.ok(graph.nodes.some(node => node.kind === 'production_constraint' && node.value === 'مشهد واحد وممثلان'))
  assert.deepEqual(graph.constraints.map(item => item.rule), ['must-preserve', 'production', 'must-not'])
  assert.ok(graph.unavailableFields.includes('audienceAction'))
  assert.doesNotThrow(() => validateCreativePhenotype(graph))
})

test('all three checked-in examples undergo the exact deterministic structural operation', () => {
  assert.equal(examples.length, 3)
  for (const example of examples) {
    const fixtureSource = {
      runId: `fixture-${example.id}`,
      candidateId: example.id,
      brief: example.brief,
      insight: example.insight,
      concept: example.concept,
    }
    const originalGraph = buildCreativePhenotype(fixtureSource)
    const result = applyCreativeIntervention(originalGraph, `seed-${example.id}`)
    assert.equal(result.status, 'applied', example.id)
    assert.equal(result.changedRelationship.fromRelation, example.expectedStructuralChange.from)
    assert.equal(result.changedRelationship.toRelation, example.expectedStructuralChange.to)
    assert.deepEqual(result.resultingGraph.nodes, originalGraph.nodes, example.id)
    assert.deepEqual(result.resultingGraph.constraints, originalGraph.constraints, example.id)
    const nodeById = new Map(originalGraph.nodes.map(node => [node.id, node]))
    assert.equal(nodeById.get(result.changedRelationship.sourceNodeId).kind, 'audience_tension', example.id)
    assert.equal(nodeById.get(result.changedRelationship.targetNodeId).kind, 'concept_mechanism', example.id)
    const resultingEdge = result.resultingGraph.relationships.find(edge => edge.id === result.intervention.relationshipId)
    assert.equal(resultingEdge.relation, 'reframes_as', example.id)
    assert.equal(resultingEdge.mutable, false, example.id)
    const changed = originalGraph.relationships.filter(edge => {
      const after = result.resultingGraph.relationships.find(item => item.id === edge.id)
      return !after || after.relation !== edge.relation || after.mutable !== edge.mutable
    })
    assert.equal(changed.length, 1, example.id)
    assert.equal(result.intervention.relationshipId, changed[0].id)
    assert.equal(example.renderedConcept, null, `${example.id} must remain a no-LLM fixture`)
  }
})

test('graph validator rejects dangling relationships and duplicate node IDs', () => {
  const graph = buildCreativePhenotype(source)
  const dangling = structuredClone(graph)
  dangling.relationships[0].targetNodeId = 'missing-node'
  assert.throws(() => validateCreativePhenotype(dangling), /relationship is invalid/)

  const duplicate = structuredClone(graph)
  duplicate.nodes[1].id = duplicate.nodes[0].id
  assert.throws(() => validateCreativePhenotype(duplicate), /node is invalid/)
})

test('one explicit relation reframe preserves all nodes, facts, constraints, and the source object', async () => {
  const sourceBefore = structuredClone(source)
  let renderInput
  const result = await runCreativeInterventionSearch({
    source,
    seed: 'fixed-seed',
    renderConcept: async input => {
      renderInput = input
      return fixtureRender()
    },
  })

  assert.equal(result.status, 'accepted')
  assert.equal(result.changedRelationship.fromRelation, 'addresses')
  assert.equal(result.changedRelationship.toRelation, 'reframes_as')
  assert.equal(result.validation.exactlyOneRelationshipChanged, true)
  assert.equal(result.validation.graphFactsAndConstraintsPreserved, true)
  assert.equal(result.validation.mandatoryFactsPresentInRenderedConcept, true)
  assert.equal(result.validation.prohibitedLiteralsAbsent, true)
  assert.equal(result.validation.checkedMandatoryFactCount, 1)
  assert.equal(result.validation.accepted, true)
  assert.match(renderInput.prompt, /MODIFIED_GRAPH_JSON=/)
  assert.deepEqual(source, sourceBefore)
})

test('same graph and seed produce the same intervention and result graph', async () => {
  const renderConcept = async () => fixtureRender()
  const first = await runCreativeInterventionSearch({ source, seed: 'repeatable', renderConcept })
  const second = await runCreativeInterventionSearch({ source, seed: 'repeatable', renderConcept })
  assert.deepEqual(first.intervention, second.intervention)
  assert.deepEqual(first.resultingGraph, second.resultingGraph)
})

test('missing mandatory fact or included prohibited literal rejects rendered output', async () => {
  const missingFact = await runCreativeInterventionSearch({
    source,
    seed: 'missing-fact',
    renderConcept: async () => fixtureRender({ coreIdea: 'A generic idea with no stated feature.' }),
  })
  assert.equal(missingFact.status, 'rejected')
  assert.equal(missingFact.validation.mandatoryFactsPresentInRenderedConcept, false)

  const prohibited = await runCreativeInterventionSearch({
    source,
    seed: 'prohibited',
    renderConcept: async () => fixtureRender({ visualNotes: 'تغطية مضمونة في كل مكان.' }),
  })
  assert.equal(prohibited.status, 'rejected')
  assert.equal(prohibited.validation.prohibitedLiteralsAbsent, false)
})

test('no eligible relationship skips rendering', async () => {
  const graph = buildCreativePhenotype(source)
  graph.relationships[0].mutable = false
  let renderCalls = 0
  const result = await runCreativeInterventionSearch({
    source,
    graph,
    seed: 'no-edge',
    renderConcept: async () => { renderCalls++; return fixtureRender() },
  })
  assert.equal(result.status, 'no-eligible-relationship')
  assert.equal(renderCalls, 0)
  assert.match(result.message, /no concept was rendered/)
})

test('rendering failure is isolated and does not leak provider error details', async () => {
  const result = await runCreativeInterventionSearch({
    source,
    seed: 'render-error',
    renderConcept: async () => { throw new Error('secret-bearing provider error must not be returned') },
  })
  assert.equal(result.status, 'render-failed')
  assert.doesNotMatch(result.message, /secret-bearing/)
  assert.ok(result.originalGraph)
  assert.ok(result.resultingGraph)
})

test('feature flag is false by default and only explicit true enables it', () => {
  assert.equal(isCreativeInterventionEnabled(undefined), false)
  assert.equal(isCreativeInterventionEnabled('false'), false)
  assert.equal(isCreativeInterventionEnabled('TRUE'), true)
})
