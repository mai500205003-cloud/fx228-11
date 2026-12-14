'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')

const { createCanonicalContext, findGroundingViolations, formatCanonicalContext, formatGroundedSourceFacts } = require('../dist/modules/canonical-context.js')
const { mapConcept } = require('../dist/modules/concept-mapper.js')
const { writeScript } = require('../dist/modules/script-writer.js')
const { InvalidProviderOutputError } = require('../dist/utils/generation.js')

function assertInvalidProviderOutput(error, label, violations) {
  assert.ok(error instanceof InvalidProviderOutputError)
  assert.equal(error.name, 'InvalidProviderOutputError')
  assert.equal(error.code, 'PROVIDER_OUTPUT_INVALID')
  assert.equal(error.status, 502)
  assert.match(error.message, new RegExp(`^${label}: provider returned an invalid response\\.`))
  for (const violation of violations) assert.ok(error.message.includes(violation), error.message)
  return true
}

function assertGroundingRejection(error, label, violations) {
  assert.ok(error instanceof Error)
  assert.equal(error.name, 'Error')
  assert.match(error.message, new RegExp(`^${label}: output contains unsupported or unbriefed content:`))
  for (const violation of violations) assert.ok(error.message.includes(violation), error.message)
  return true
}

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

test('Script rejects unbriefed features, offers, and claims', async () => {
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
  await assert.rejects(
    writeScript(concept, {
      domain: 'trail running',
      problem: brief,
      target: 'urban trail runners',
      canonicalContext,
      language: 'en',
      provider,
    }),
    error => assertGroundingRejection(error, 'Script generation', [
      'QR technology',
      'application or software',
      'discount, offer, or reward',
      'unsupported guarantee or superlative',
      'unsupported quantified claim',
    ]),
  )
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

test('Concept rejects a QR feature even when competitors use QR codes', async () => {
  const brief = `Client: Local restaurant serving breakfast and sandwiches.
JTBD: Help workers and students choose a satisfying meal during a busy day.
Challenge: Customers see nearby restaurants as similar and trade off speed against taste.
Audience: Workers and students in the city center.
Competition: Nearby cafes and quick-service restaurants.
Competitors use QR codes to show their menus.
Constraints: Do not add menu items, promotions, prices, or QR codes.`
  const canonical = createCanonicalContext(brief)
  const provider = {
    generateCreativeText: async () => ({ text: JSON.stringify({
      title: 'Breakfast, Without the Tradeoff',
      tagline: 'A quick pause with familiar taste',
      coreIdea: 'Help busy customers choose a satisfying meal.',
      visualNotes: 'Add a QR code that unlocks a new menu.',
      creativeDevice: 'A QR code unlocks a new menu.',
      emotionalArc: 'Rush to relief',
      targetParadox: 'Customers want speed and taste.',
      lateralThinkingTechniques: ['Reversal'],
    }) }),
  }
  const context = {
    domain: 'restaurant',
    problem: brief,
    target: 'Workers and students',
    canonicalContext: canonical,
    language: 'en',
    provider,
  }

  await assert.rejects(
    mapConcept({
      mainInsight: 'Offer a satisfying pause within a busy day.',
      canonicalContext: canonical,
    }, context),
    error => assertInvalidProviderOutput(error, 'Concept generation', ['QR technology']),
  )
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

test('grounding checks scope negation locally, prioritize explicit bans, and catch unbriefed prices and channels', () => {
  const context = createCanonicalContext(`Client: City transit agency.
Competition: Other transit apps use Instagram.
Constraints: Do not add a new app, Instagram channel, discount, or unsupported fees.`)

  assert.deepEqual(findGroundingViolations(
    context,
    'No verified claim is supplied. Add an app and Instagram campaign with a 10% discount for $20.',
  ), [
    'application or software',
    'discount, offer, or reward',
    'price, fee, or currency claim',
    'named social or messaging channel',
    'unsupported quantified claim',
  ])
})

test('grounding detects Arabic feature and offer violations without treating word substrings as negation', () => {
  const context = createCanonicalContext(`العميل: هيئة نقل محلية.
التحدي: تشجيع السكان على استخدام وسائل النقل اليومية.
القيود: لا تضف تطبيقات أو رموز QR أو خصومات.`)

  assert.deepEqual(findGroundingViolations(
    context,
    'استخدم تطبيقاً ورمز QR وخصماً بنسبة ١٠٪.',
  ), [
    'QR technology',
    'application or software',
    'discount, offer, or reward',
    'unsupported quantified claim',
  ])
})

test('one output field cannot negate a prohibited item in another field', () => {
  const context = createCanonicalContext('Client: City transit agency.')

  assert.deepEqual(findGroundingViolations(context, {
    title: 'Unbriefed concept',
    visualNotes: 'Add a QR code to the station.',
  }), ['QR technology'])
})

test('fallback source facts exclude briefing mentions explicitly prohibited by the constraints', () => {
  const context = createCanonicalContext(`Brand: City transit agency.
Challenge: Riders need help planning everyday journeys.
Competition: Other agencies use a mobile app and QR codes.
Constraints: Do not add apps or QR codes.`)

  const sourceFacts = formatGroundedSourceFacts(context)
  assert.match(sourceFacts, /Riders need help planning everyday journeys/)
  assert.doesNotMatch(sourceFacts, /mobile app|QR code/i)
})

test('grounding rejects new dishes, props, campaign names, hashtags, and absolute claims', () => {
  const context = createCanonicalContext(`Client: Local family restaurant.
Known facts: The current menu includes koshari.
Competition: Other restaurants use Instagram.
Constraints: Do not add new dishes, campaign props, hashtags, or unsupported claims.`)

  const violations = findGroundingViolations(context, {
    title: 'The best lunch every time #QuietMeal',
    coreIdea: 'Introduce "Key of Memories" campaign and serve moussaka.',
    visualNotes: 'Give every table a story card and an old key.',
  })

  assert.ok(violations.includes('unsupported guarantee or superlative'))
  assert.ok(violations.includes('unbriefed menu item or dish'))
  assert.ok(violations.includes('unbriefed product, container, or campaign prop'))
  assert.ok(violations.includes('unbriefed hashtag or named campaign'))
  assert.deepEqual(findGroundingViolations(context, 'Koshari is on the current menu.'), [])
  assert.deepEqual(findGroundingViolations(context, 'Do not add moussaka, a story card, or #QuietMeal; it is not the best option.'), [])

  const arabicContext = createCanonicalContext(`العميل: مطعم عائلي.
الحقائق: المنيو الحالي فقط معتمد.
القيود: لا تضف أطباقاً أو أدوات أو آليات جديدة.`)
  assert.ok(findGroundingViolations(
    arabicContext,
    'في كل طاولة يستقبل الزبون مفتاحاً قديماً وبطاقة قصصية.',
  ).includes('unbriefed product, container, or campaign prop'))
})

test('grounding distinguishes allowed competitor references from proposed features and honors Arabic negation', () => {
  const context = createCanonicalContext(`العميل: هيئة نقل محلية.
المنافسة: المنافسون يستخدمون إنستغرام ويقدمون خصومات.
القيود: لا تضف تطبيقاً أو خصماً أو حملة على إنستغرام.`)

  assert.deepEqual(
    findGroundingViolations(context, 'المنافسون يستخدمون إنستغرام ويقدمون خصومات.'),
    [],
  )
  assert.ok(findGroundingViolations(context, 'Launch an Instagram campaign with a discount.').includes('named social or messaging channel'))
  assert.ok(findGroundingViolations(context, 'استخدم خصماً مضموناً كل مرة.').includes('unsupported guarantee or superlative'))
  assert.deepEqual(findGroundingViolations(context, 'ما تضيفش تطبيق أو خصم؛ مش هنستخدم إنستغرام.'), [])
})

test('Concept rejects unbriefed items, props, campaigns, and claims', async () => {
  const brief = `Client: Local family restaurant.
Challenge: Help nearby workers choose lunch during the workday.
Known facts: The current menu includes koshari.
Constraints: Do not add new dishes, campaign props, hashtags, or unsupported claims.`
  const canonicalContext = createCanonicalContext(brief)
  const conceptProvider = {
    generateCreativeText: async () => ({ text: JSON.stringify({
      title: 'The best lunch every time #QuietMeal',
      tagline: 'A new choice for lunch',
      coreIdea: 'Introduce "Key of Memories" campaign and serve moussaka.',
      visualNotes: 'Give every table a story card and an old key.',
      creativeDevice: 'The story card unlocks a new dish.',
      emotionalArc: 'Hunger becomes surprise',
      targetParadox: 'A quick meal becomes a lasting memory',
      lateralThinkingTechniques: ['Reversal'],
    }) }),
  }
  const context = {
    domain: 'restaurant',
    problem: brief,
    target: 'Nearby workers',
    language: 'en',
    provider: conceptProvider,
  }

  await assert.rejects(
    mapConcept({ mainInsight: 'Help workers choose lunch.' }, context),
    error => assertInvalidProviderOutput(error, 'Concept generation', [
      'unsupported guarantee or superlative',
      'unbriefed menu item or dish',
      'unbriefed product, container, or campaign prop',
      'unbriefed hashtag or named campaign',
    ]),
  )
})

test('Script rejects unbriefed items and claims for a valid grounded concept', async () => {
  const brief = `Client: Local family restaurant.
Challenge: Help nearby workers choose lunch during the workday.
Known facts: The current menu includes koshari.
Constraints: Do not add new dishes, campaign props, hashtags, or unsupported claims.`
  const canonicalContext = createCanonicalContext(brief)
  const concept = {
    title: 'A Familiar Lunch Pause',
    tagline: 'A quick choice for a workday',
    coreIdea: 'Help nearby workers choose listed koshari for lunch during the workday.',
    canonicalContext,
  }

  await assert.rejects(
    writeScript(concept, {
      domain: 'restaurant',
      problem: brief,
      target: 'Nearby workers',
      language: 'en',
      canonicalContext,
      provider: {
        generateCreativeText: async () => ({ text: JSON.stringify({
          script: 'Serve moussaka on a story card and promise the best lunch every time #QuietMeal.',
          beats: ['recognition', 'transformation', 'arrival'],
          cameraLanguage: 'Show an old key and a new menu.',
          narrativeStrategy: 'Use the named campaign.',
          emotionalTurning: 'The offer guarantees a better meal.',
          lateralThinkingTechniques: ['Reversal'],
        }) }),
      },
    }),
    error => assertGroundingRejection(error, 'Script generation', [
      'unsupported guarantee or superlative',
      'unbriefed menu item or dish',
      'unbriefed product, container, or campaign prop',
      'unbriefed hashtag or named campaign',
    ]),
  )
})

test('banking grounding catches unsupported returns and recurring benefits without flagging non-financial language', () => {
  const context = createCanonicalContext(`Client: Saudi retail bank.
Challenge: Help young adults understand everyday finances.
Constraints: Do not promise interest, returns, monthly financial benefits, or account features.`)

  for (const claim of [
    'A bank account pays interest each month.',
    'The savings account returns 8% every year.',
    'The account gives you a gift every month.',
    'الفائدة = الفلوس اللي تطلع لك كهدية كل شهر.',
  ]) {
    assert.ok(
      findGroundingViolations(context, claim).includes('unsupported financial return or recurring benefit'),
      `Expected a grounding violation for: ${claim}`,
    )
  }

  for (const metaphor of [
    'A paperclip is a visual metaphor for how interests link everyday choices.',
    'A banking campaign uses a plate of mandi as a visual metaphor for familiar financial language.',
  ]) {
    assert.deepEqual(findGroundingViolations(context, metaphor), [])
  }

  const authorizedContext = createCanonicalContext(`Client: Saudi retail bank.
Known facts: The savings account pays interest monthly.`)
  assert.deepEqual(
    findGroundingViolations(authorizedContext, 'The savings account pays interest monthly.'),
    [],
  )
})

test('Kuwaiti delivery grounding catches invented dishes and group-ordering features but preserves metaphors', () => {
  const context = createCanonicalContext(`Client: Kuwaiti food delivery platform.
Challenge: Encourage friends to order from participating restaurants.
Known facts: Participating restaurants offer the dishes listed in their own menus.
Constraints: Do not invent menu items, combined meals, or app ordering capabilities.`)
  const inventedOrder = 'يلمس كل صديق أيقونة طعامه: برجر، شاورما، بيتزا؛ ثم يدمج التطبيق الطلبات في وجبة واحدة بزر «أرسل الآن».'
  const violations = findGroundingViolations(context, inventedOrder)

  assert.ok(violations.includes('unbriefed menu item or dish'))
  assert.ok(violations.includes('unbriefed group-ordering capability'))
  assert.ok(
    findGroundingViolations(context, 'Friends combine their choices into one composite meal.')
      .includes('unbriefed group-ordering capability'),
  )
  assert.deepEqual(
    findGroundingViolations(
      context,
      'A paper-plane metaphor brings different meal preferences together without changing how anyone orders.',
    ),
    [],
  )
  assert.deepEqual(
    findGroundingViolations(context, 'A composite meal is a metaphor for friendship, not an ordering feature.'),
    [],
  )
  assert.ok(
    findGroundingViolations(context, 'The app offers a composite meal as a visual metaphor for friendship.')
      .includes('unbriefed group-ordering capability'),
  )

  const authorizedContext = createCanonicalContext(`Client: Kuwaiti food delivery platform.
Known facts: Shawarma and pizza are listed menu items. The app supports a group-ordering feature and a send-now button.`)
  assert.deepEqual(
    findGroundingViolations(
      authorizedContext,
      'The app supports a group-ordering feature and send-now button for shawarma and pizza orders.',
    ),
    [],
  )
})

test('transit grounding catches invented stops and navigation while allowing explicit metaphor', () => {
  const context = createCanonicalContext(`Client: Public transit network.
Challenge: Increase awareness of existing bus and rail services.
Known facts: Service operates on published routes.
Constraints: Do not invent routes, stops, destinations, or navigation features.`)

  assert.ok(
    findGroundingViolations(
      context,
      'The next stop is the coffee shop, and the app adds a Friend Stop to the rider itinerary.',
    ).includes('unbriefed transit route, stop, or navigation'),
  )
  assert.deepEqual(
    findGroundingViolations(
      context,
      'As a metaphor, the next stop in the story is a new idea, not a transit destination.',
    ),
    [],
  )
  assert.deepEqual(findGroundingViolations(context, 'The next stop is confidence.'), [])
  assert.ok(
    findGroundingViolations(
      context,
      'The transit app guides riders to the coffee shop using a new navigation feature.',
    ).includes('unbriefed transit route, stop, or navigation'),
  )
  assert.ok(
    findGroundingViolations(
      context,
      'The transit app guides riders to the coffee shop as a symbolic route.',
    ).includes('unbriefed transit route, stop, or navigation'),
  )

  const authorizedContext = createCanonicalContext(`Client: Public transit network.
Known facts: The next stop on the published route is the coffee shop.`)
  assert.deepEqual(
    findGroundingViolations(authorizedContext, 'The next stop on the published route is the coffee shop.'),
    [],
  )
})

test('community grounding catches unsupported sponsorship, impact, and facilities without flagging symbolic language', () => {
  const context = createCanonicalContext(`Client: Community food network nonprofit.
Challenge: Recruit volunteers for pantry shifts.
Known facts: The organization coordinates community food-pantry locations.
Constraints: Do not claim corporate sponsorship, operational impact, or new facilities or services.`)

  assert.ok(
    findGroundingViolations(context, 'Employers can sponsor volunteer clips.').includes('unbriefed corporate sponsorship'),
  )
  assert.ok(
    findGroundingViolations(context, 'Every volunteer clip keeps the pantry running.').includes('unsupported community impact claim'),
  )
  assert.ok(
    findGroundingViolations(
      context,
      'Create a digital community board on a lamppost and open a volunteer station inside the pantry.',
    ).includes('unbriefed community facility or placement'),
  )
  assert.ok(
    findGroundingViolations(context, 'The pantry is located on Cedar Street.')
      .includes('unbriefed community facility or placement'),
  )
  assert.ok(
    findGroundingViolations(
      context,
      'Create a digital community board as a visual metaphor for volunteer connection.',
    ).includes('unbriefed community facility or placement'),
  )
  assert.deepEqual(
    findGroundingViolations(
      context,
      'A paperclip chain symbolizes volunteers connecting; it makes no claim about pantry capacity or a physical station.',
    ),
    [],
  )

  const authorizedContext = createCanonicalContext(`Client: Community food network nonprofit.
Known facts: Employers sponsor volunteer clips. Every volunteer clip keeps the pantry running. Existing services include a digital community board and a volunteer station inside the pantry. The pantry is located on Cedar Street.`)
  for (const supportedClaim of [
    'Employers sponsor volunteer clips.',
    'Every volunteer clip keeps the pantry running.',
    'The digital community board and volunteer station inside the pantry are existing services.',
    'The pantry is located on Cedar Street.',
  ]) {
    assert.deepEqual(findGroundingViolations(authorizedContext, supportedClaim), [])
  }
})
