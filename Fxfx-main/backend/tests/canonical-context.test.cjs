'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')

const { createCanonicalContext, findGroundingViolations, formatCanonicalContext } = require('../dist/modules/canonical-context.js')
const { mapConcept } = require('../dist/modules/concept-mapper.js')
const { writeScript } = require('../dist/modules/script-writer.js')

const heavyBrief = `Brand: Northstar Athletic
Product: adaptive trail-running shoe
JTBD: help experienced runners move confidently through changing terrain
Background: Northstar is entering a crowded premium running market after ten years in road footwear.
Challenge: existing trail shoes force a tradeoff between protection and natural foot movement
Audience: urban trail runners aged 28-44
Audience Shift: they want outdoor capability but do not identify as extreme athletes
Market Situation: premium category growth is slowing as buyers demand visible daily utility
Competitive Landscape: incumbents sell aggressive grip and race imagery
History: the brand previously withdrew a low-traction trail model
MUST PRESERVE: the heel tab must remain blue
CONSTRAINT: do not claim injury prevention`

test('canonical context preserves heavy agency sections and mandatory constraints', () => {
  const canonical = createCanonicalContext(heavyBrief)
  assert.equal(canonical.rawBrief, heavyBrief)
  assert.deepEqual(canonical.brandOrProduct, ['Northstar Athletic', 'adaptive trail-running shoe'])
  assert.deepEqual(canonical.jtbd, ['help experienced runners move confidently through changing terrain'])
  assert.deepEqual(canonical.challenge, ['existing trail shoes force a tradeoff between protection and natural foot movement'])
  assert.deepEqual(canonical.audience, ['urban trail runners aged 28-44'])
  assert.deepEqual(canonical.audienceShift, ['they want outdoor capability but do not identify as extreme athletes'])
  assert.deepEqual(canonical.competition, ['incumbents sell aggressive grip and race imagery'])
  assert.deepEqual(canonical.history, ['the brand previously withdrew a low-traction trail model'])
  assert.ok(canonical.mandatoryConstraints.some(value => value.includes('heel tab must remain blue')))
  assert.ok(canonical.mandatoryConstraints.some(value => value.includes('do not claim injury prevention')))

  const formatted = formatCanonicalContext(canonical)
  for (const marker of [
    'Northstar Athletic',
    'help experienced runners move confidently',
    'changing terrain',
    'urban trail runners',
    'incumbents sell aggressive grip',
    'heel tab must remain blue',
    'do not claim injury prevention',
  ]) assert.ok(formatted.includes(marker), `${marker} must survive formatting`)
})

test('concept and script prompts both receive canonical heavy-brief context', async () => {
  const canonical = createCanonicalContext(heavyBrief)
  const prompts = []
  const provider = {
    generateCreativeText: async (prompt, system) => {
      prompts.push({ prompt, system })
      if (prompt.includes('Transform this strategic insight')) {
        return {
          text: JSON.stringify({
            title: 'Northstar: The Sure-Step Trail',
            tagline: 'Natural movement, assured',
            coreIdea: 'Northstar translates confident trail adaptability into protection for runners who want natural movement.',
            visualNotes: 'A blue heel tab at the edge of a shifting trail.',
            creativeDevice: 'Terrain-responsive visual rhythm that distinguishes Northstar from incumbent category competitors.',
            emotionalArc: 'A previous Northstar history of setbacks becomes confidence and exploration.',
            targetParadox: 'runners in an urban market want protection without feeling restricted',
            lateralThinkingTechniques: ['Constraint reversal'],
          }),
        }
      }
      return {
        text: JSON.stringify({
          script: 'A Northstar runner in an urban market, with a history of road running, chooses the adaptive shoe over incumbent category products and follows a changing trail, preserving protection without restriction.',
          beats: ['recognition', 'transformation', 'arrival'],
          cameraLanguage: 'Close tracking shots open into a stable horizon.',
          narrativeStrategy: 'Show capability through movement rather than claims.',
          emotionalTurning: 'Protection becomes confidence.',
          lateralThinkingTechniques: ['Constraint reversal'],
        }),
      }
    },
  }
  const context = {
    domain: 'premium running',
    problem: heavyBrief,
    target: 'urban trail runners',
    canonicalContext: canonical,
    language: 'en',
    provider,
  }

  const concept = await mapConcept({
    mainInsight: 'Design reassurance as natural, adaptable confidence.',
    canonicalContext: canonical,
  }, context)
  const script = await writeScript(concept, context, ['Keep the heel tab blue.', 'Do not introduce injury-prevention claims.'])

  assert.equal(concept.canonicalContext.rawBrief, heavyBrief)
  assert.equal(script.canonicalContext.rawBrief, heavyBrief)
  const conceptPrompt = prompts.find(item => item.prompt.includes('Transform this strategic insight')).prompt
  const scriptPrompt = prompts.find(item => item.prompt.includes('Write a cinematic 30-second screenplay')).prompt
  for (const marker of ['Northstar Athletic', 'urban trail runners', 'changing terrain', 'heel tab must remain blue', 'do not claim injury prevention']) {
    assert.ok(conceptPrompt.includes(marker), `Concept prompt lost ${marker}`)
    assert.ok(scriptPrompt.includes(marker), `Script prompt lost ${marker}`)
  }
  assert.ok(scriptPrompt.includes('Keep the heel tab blue'))
})

test('Script replaces unbriefed features, offers, and claims with brief-derived copy', async () => {
  const brief = `Brand: Northstar Athletic
Challenge: runners need confidence on changing terrain
Audience: urban trail runners
Constraints: Do not invent QR codes, apps, discounts, or service guarantees.`
  const canonicalContext = createCanonicalContext(brief)
  const provider = {
    generateCreativeText: async () => ({
      text: JSON.stringify({
        script: 'A QR code opens an app with a 20% discount and guarantees faster, safer running.',
        beats: ['recognition', 'transformation', 'arrival'],
        cameraLanguage: 'A close-up on a QR code.',
        narrativeStrategy: 'Promise guaranteed results through an app discount.',
        emotionalTurning: 'The offer guarantees safety.',
        lateralThinkingTechniques: ['Technology'],
      }),
    }),
  }
  const concept = {
    title: 'Confidence in Motion',
    tagline: 'Move with confidence',
    coreIdea: 'Show confidence through natural movement on changing terrain.',
    canonicalContext,
  }
  const script = await writeScript(concept, {
    domain: 'trail running',
    problem: brief,
    target: 'urban trail runners',
    canonicalContext,
    language: 'en',
    provider,
  })

  assert.match(script.script, /Northstar Athletic|changing terrain|urban trail runners/i)
  const generatedFields = { ...script }
  delete generatedFields.canonicalContext
  assert.doesNotMatch(JSON.stringify(generatedFields), /QR code|\bdiscount\b|\bguarantee(?:s|d)?\b|\bapp\b/i)
})

test('Arabic standalone and inline headings populate canonical fields', () => {
  const brief = `العميل: مطعم محلي يقدم وجبات فطور وسندوتشات.
المهمة: مساعدة الموظفين والطلاب على اختيار وجبة مناسبة خلال يوم مزدحم.
التحدي
يرى العملاء أن المطاعم متشابهة ويوازنون بين السرعة والطعم.
الجمهور: موظفون وطلاب في القاهرة.
تحول الجمهور
يريدون تجربة سريعة لكنهم يقدرون الطعم المحلي.
السوق:
توجد مطاعم سريعة ومقاهٍ محلية كثيرة.
المنافسة: المطاعم القريبة وسلاسل الوجبات السريعة.
التاريخ
بدأ المطعم قبل عشر سنوات.
القيود:
لا تضف أصنافاً أو عروضاً غير مذكورة.`
  const canonical = createCanonicalContext(brief)

  assert.deepEqual(canonical.brandOrProduct, ['مطعم محلي يقدم وجبات فطور وسندوتشات.'])
  assert.deepEqual(canonical.jtbd, ['مساعدة الموظفين والطلاب على اختيار وجبة مناسبة خلال يوم مزدحم.'])
  assert.ok(canonical.challenge.some(value => value.includes('يرى العملاء')))
  assert.deepEqual(canonical.audience, ['موظفون وطلاب في القاهرة.'])
  assert.ok(canonical.audienceShift.some(value => value.includes('يريدون تجربة سريعة')))
  assert.deepEqual(canonical.marketSituation, ['توجد مطاعم سريعة ومقاهٍ محلية كثيرة.'])
  assert.deepEqual(canonical.competition, ['المطاعم القريبة وسلاسل الوجبات السريعة.'])
  assert.deepEqual(canonical.history, ['بدأ المطعم قبل عشر سنوات.'])
  assert.ok(canonical.mandatoryConstraints.some(value => value.includes('لا تضف أصنافاً')))
  assert.deepEqual(createCanonicalContext('Task: Make the service easier to choose.').jtbd, [
    'Make the service easier to choose.',
  ])
})

test('fallbacks after invented features remain isolated to the current brief', async () => {
  const brief = `Client: Local restaurant serving breakfast and sandwiches.
JTBD: Help workers and students choose a satisfying meal during a busy day.
Challenge: Customers see nearby restaurants as similar and trade off speed against taste.
Audience: Workers and students in the city center.
Competition: Nearby cafes and quick-service restaurants.
Constraints: Do not add menu items, promotions, prices, or features not stated here.`
  const canonical = createCanonicalContext(brief)
  const prompts = []
  const provider = {
    generateCreativeText: async prompt => {
      prompts.push(prompt)
      if (prompt.includes('Transform this strategic insight')) {
        return { text: JSON.stringify({
          title: 'Breakfast, Without the Tradeoff',
          tagline: 'A quick pause with familiar taste',
          coreIdea: 'Help busy customers choose a satisfying meal.',
          visualNotes: 'Add a QR code that unlocks a new menu.',
          creativeDevice: 'A QR code unlocks a new menu.',
          emotionalArc: 'Rush to relief',
          targetParadox: 'Customers want speed and taste.',
          lateralThinkingTechniques: ['Reversal'],
        }) }
      }
      return { text: JSON.stringify({
        script: 'A QR code unlocks a special menu and discount.',
        beats: ['recognition', 'transformation', 'arrival'],
        cameraLanguage: 'Close-up on the QR code.',
        narrativeStrategy: 'Use a QR code and discount.',
        emotionalTurning: 'The offer surprises the customer.',
        lateralThinkingTechniques: ['Reversal'],
      }) }
    },
  }
  const context = {
    domain: 'restaurant',
    problem: brief,
    target: 'Workers and students',
    canonicalContext: canonical,
    language: 'en',
    provider,
  }

  const concept = await mapConcept({ mainInsight: 'Offer a satisfying pause within a busy day.', canonicalContext: canonical }, context)
  const script = await writeScript(concept, context)
  const output = JSON.stringify({ concept, script })

  assert.ok(!/DAC|Dettol|Clorox|GENTO|JIF|Method|VFM|lavender|fragrance|floor.cleaning|cleaning/i.test(output))
  assert.ok(!/QR code|discount|special menu/i.test(output))
  assert.equal(concept.canonicalContext.rawBrief, brief)
  assert.equal(script.canonicalContext.rawBrief, brief)
  assert.ok(prompts.every(prompt => !/Use only DAC|Dettol|Clorox|VFM/i.test(prompt)))
})

test('grounding validator rejects unbriefed technology, offers, and claims but permits negated constraints', () => {
  const context = createCanonicalContext(`Client: City transit agency.
Challenge: Occasional riders overlook transit for everyday journeys.
Known facts: No verified speed, coverage, or fare claims are supplied.
Constraints: Do not invent QR codes, apps, dashboards, discounts, guarantees, or performance claims.`)

  assert.deepEqual(findGroundingViolations(context, 'Add a QR code, app dashboard, 20% discount, and guaranteed five-minute service.'), [
    'QR technology',
    'application or software',
    'dashboard or automation',
    'discount, offer, or reward',
    'unsupported guarantee or superlative',
    'unsupported quantified claim',
  ])
  assert.deepEqual(findGroundingViolations(context, 'Do not promise a discount or guaranteed travel time; no app or QR code is proposed.'), [])
  assert.deepEqual(findGroundingViolations(
    createCanonicalContext('The brief explicitly authorizes a QR code and a 10% discount.'),
    'Use a QR code and a 10% discount.',
  ), [])
})
