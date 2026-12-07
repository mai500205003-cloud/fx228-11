export interface CanonicalContext {
  rawBrief: string
  brandOrProduct: string[]
  jtbd: string[]
  challenge: string[]
  audience: string[]
  audienceShift: string[]
  marketSituation: string[]
  competition: string[]
  history: string[]
  background: string[]
  mandatoryConstraints: string[]
}

function normalize(value: string): string {
  return value.replace(/\s+/g, ' ').trim()
}

function cleanLines(text: string): string[] {
  return text.replace(/\r\n/g, '\n').split('\n').map(normalize).filter(Boolean)
}

function compactUnique(values: string[], maximum = 12): string[] {
  const result: string[] = []
  for (const value of values) {
    const clean = normalize(value)
    if (!clean || clean.length > 600) continue
    if (!result.some(existing => existing.toLocaleLowerCase() === clean.toLocaleLowerCase())) result.push(clean)
    if (result.length >= maximum) break
  }
  return result
}

function isSectionHeading(value: string): boolean {
  return /^(?:section\s+\d+|background|challenge|competitive\s+landscape|strategic\s+challenge|communication\s+objectives|targeted\s+impact|achievement|our\s+take|big\s+idea|key\s+message|creative\s+execution|jtbd|history|audience|audience\s+shift|market(?:\s+situation)?|competition|constraints?|العميل|العلامة\s+التجارية|المنتج|المهمة|التحدي|الجمهور(?:\s+المستهدف)?|تحول\s+الجمهور|تغير\s+سلوك\s+الجمهور|السوق|المنافسة|المشهد\s+التنافسي|التاريخ|الخلفية|القيود|الشروط|الحقائق)$/i.test(
    value.replace(/\s*[:：]\s*$/, '').trim(),
  )
}

function extractLabeled(lines: string[], labels: RegExp, continuationLimit = 6): string[] {
  const values: string[] = []
  const labelSource = labels.source.replace(/^\^|\$$/g, '')
  const inlineWithoutColon = new RegExp(`^(?:${labelSource})\\s+(.+)$`, labels.flags)
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index]
    const inline = line.match(/^([^:：\n]{1,60})\s*[:：]\s*(.+)$/)
    if (inline && labels.test(inline[1].trim())) values.push(normalize(inline[2]))
    else {
      const noColon = line.match(inlineWithoutColon)
      if (noColon && !noColon[1].includes(':') && !noColon[1].includes('：')) {
        values.push(normalize(noColon[1]))
      }
    }

    if (!labels.test(line.replace(/\s*[:：]\s*$/, '').trim())) continue
    const standaloneInline = line.match(/^(?:.{1,50})[:：]\s*(.+)$/)
    if (standaloneInline) values.push(normalize(standaloneInline[1]))
    for (let next = index + 1; next < Math.min(lines.length, index + 1 + continuationLimit); next++) {
      const candidate = lines[next]
      if (isSectionHeading(candidate.replace(/[:：].*$/, ''))) break
      if (/^[A-Za-z][A-Za-z &/()-]{1,50}\s*$/.test(candidate) && candidate.split(/\s+/).length <= 5) {
        if (!candidate.toLocaleLowerCase().includes('challenge')) break
      }
      if (/^[\u0600-\u06FF\s]{2,50}$/.test(candidate) && candidate.split(/\s+/).length <= 6) break
      if (/^[-•]/.test(candidate) || candidate.length >= 12) values.push(normalize(candidate.replace(/^[-•]\s*/, '')))
    }
  }
  return compactUnique(values)
}

function sentences(rawBrief: string): string[] {
  return rawBrief
    .replace(/\r?\n+/g, ' ')
    .replace(/\s+-\s+/g, '. ')
    .split(/(?<=[.!?])\s+|\n+/)
    .map(normalize)
    .filter(sentence => sentence.length >= 12)
}

function semantic(rawBrief: string, patterns: RegExp[], maximum = 10): string[] {
  const found: string[] = []
  const text = normalize(rawBrief)
  for (const sentence of sentences(text)) {
    if (patterns.some(pattern => pattern.test(sentence))) found.push(sentence)
  }
  return compactUnique(found, maximum)
}

function firstMatch(raw: string, pattern: RegExp): string[] {
  const match = raw.match(pattern)
  return match?.[1] ? [normalize(match[1])] : []
}

export function createCanonicalContext(brief: string): CanonicalContext {
  const rawBrief = typeof brief === 'string' ? brief.trim() : ''
  const normalized = normalize(rawBrief)
  const lines = cleanLines(rawBrief)

  const brandOrProduct = compactUnique([
    ...extractLabeled(lines, /^(?:brand|brand name|product|product name|client|organization|العميل|العلامة التجارية|اسم العلامة|المنتج|اسم المنتج|الجهة)$/i),
  ], 8)

  const jtbd = compactUnique([
    ...extractLabeled(lines, /^(?:jtbd|jobs?\s+to\s+be\s+done|task|objective|وظيفة العميل|مهمة العميل|المهمة)$/i),
  ], 6)

  const challenge = compactUnique([
    ...extractLabeled(lines, /^(?:challenge|key challenge|strategic challenge|problem|التحدي|التحدي الرئيسي|التحدي الاستراتيجي|المشكلة)$/i),
  ], 10)

  const history = compactUnique([
    ...extractLabeled(lines, /^(?:history|brand history|background history|prior work|التاريخ|تاريخ العلامة|تاريخ العلامة التجارية|الخلفية التاريخية)$/i),
  ], 8)

  const competition = compactUnique([
    ...extractLabeled(lines, /^(?:competitive landscape|competition|competitors?|category where it competes|المنافسة|المنافسون|المشهد التنافسي|المنافسين)$/i),
  ], 12)

  const audienceShift = compactUnique([
    ...extractLabeled(lines, /^(?:audience shift|change in behaviour|change in behavior|consumer shift|targeted impact|تحول الجمهور|تغير الجمهور|التغير في سلوك الجمهور|تغير سلوك الجمهور|تحول سلوك الجمهور)$/i),
  ], 12)

  const audience = compactUnique([
    ...extractLabeled(lines, /^(?:audience|target audience|context who we are talking to|ta motivation|users?|consumers?|الجمهور|الجمهور المستهدف|الفئة المستهدفة|المستهلكون|المستخدمون)$/i),
  ], 10)

  const marketSituation = compactUnique([
    ...extractLabeled(lines, /^(?:market situation|marketplace|other market trends|market|وضع السوق|حالة السوق|السوق|اتجاهات السوق)$/i),
    ...semantic(normalized, [
      /\b(?:market trend|other market trends)\b.{0,180}/i,
    ], 8),
  ], 8)

  const background = compactUnique([
    ...extractLabeled(lines, /^(?:background|business state of the market|section 2|الخلفية|نبذة|نبذة عن العلامة)$/i),
  ], 8)

  const mandatoryConstraints = compactUnique([
    ...extractLabeled(lines, /^(?:mandatory constraints?|constraints?|product facts?|known facts?|requirements?|must preserve|القيود|الشروط|المتطلبات|الحقائق|حقائق المنتج|معلومات مؤكدة)$/i),
    ...lines
      .filter(line => /^(?:-?\s*)(?:MUST PRESERVE|PRODUCT FACT|MANDATORY CONSTRAINT|CONSTRAINT|DO NOT|DON'T|MUST |SHOULD ONLY)\b/i.test(line))
      .map(line => line.replace(/^[-•]\s*/, '').trim()),
    ...firstMatch(normalized, /(?:The focus(?:\s+The Focus)? should be on|The Focus should be on)\s+(.{15,220}?)(?:Considerations?|Deliverables?|$)/i),
    ...firstMatch(normalized, /campaign should be tailored to\s+(.{15,220}?)(?:market|our platforms|$)/i),
  ], 12)

  return {
    rawBrief,
    brandOrProduct,
    jtbd,
    challenge,
    audience,
    audienceShift,
    marketSituation,
    competition,
    history,
    background,
    mandatoryConstraints,
  }
}

export function formatCanonicalContext(context: CanonicalContext | null | undefined): string {
  if (!context) return ''
  const section = (label: string, values: string[]) => values.length ? `${label}: ${values.join(' | ')}` : ''
  const structured = [
    section('Brand/Product', context.brandOrProduct),
    section('JTBD', context.jtbd),
    section('Challenge', context.challenge),
    section('Audience', context.audience),
    section('Audience Shift', context.audienceShift),
    section('Market Situation', context.marketSituation),
    section('Competitive Landscape', context.competition),
    section('History', context.history),
    section('Background', context.background),
    section('Mandatory Constraints', context.mandatoryConstraints),
  ].filter(Boolean).join('\n')

  return [
    'CANONICAL_CONTEXT_START',
    structured,
    'FULL_BRIEF:',
    context.rawBrief,
    'CANONICAL_CONTEXT_END',
  ].filter(Boolean).join('\n')
}

export function formatGroundedSourceFacts(context: CanonicalContext | null | undefined): string {
  if (!context) return ''
  const facts = [
    ...context.brandOrProduct,
    ...context.jtbd,
    ...context.challenge,
    ...context.audience,
    ...context.audienceShift,
    ...context.marketSituation,
    ...context.competition,
    ...context.history,
    ...context.background,
  ]
  if (facts.length) return facts.join(' | ')
  return context.rawBrief
    .split(/\r?\n/)
    .filter(line => !NEGATION.test(line))
    .join(' | ')
}

export function formatStrategicGrounding(context: CanonicalContext | null | undefined): string {
  if (!context) return ''
  const list = (values: string[]) => values.length ? values.join(' | ') : 'Not explicitly supplied'
  return [
    'STRICT_STRATEGIC_GROUNDING_AND_PRODUCT_REALITY:',
    `- Directly solve this challenge: ${list(context.challenge)}.`,
    `- Address only the competitive context supplied in this brief: ${list(context.competition)}.`,
    `- Use this history credibly: ${list(context.history)}.`,
    `- Reflect this audience shift: ${list(context.audienceShift)}.`,
    `- Respect these mandatory constraints and stated products: ${list(context.mandatoryConstraints)}.`,
    '- Use only brands, products, features, settings, claims, prices, and offers explicitly supplied in the current brief.',
    '- Do not add a new product, feature, performance claim, price, promotion, or offer.',
    '- Do not introduce QR codes, AR/VR, apps, dashboards, automation, hardware, interactive systems, or new service formats unless the brief affirmatively authorizes them.',
    '- Do not turn a prohibition or a statement that a fact is unknown into permission to use that feature or claim.',
    '- Treat missing information as unknown; do not fill gaps with assumptions from other projects.',
  ].join('\n')
}

const GROUNDING_RULES: Array<{ name: string; pattern: RegExp }> = [
  { name: 'QR technology', pattern: /\bqr(?:\s*code)?s?\b/i },
  { name: 'augmented reality', pattern: /\bar\b|augmented reality|realidad aumentada|واقع معزز/i },
  { name: 'virtual reality', pattern: /\bvr\b|virtual reality|realidad virtual|واقع افتراضي/i },
  { name: 'application or software', pattern: /\b(?:apps?|applications?|software|websites?|web-based|mobile-first)\b/i },
  { name: 'dashboard or automation', pattern: /\b(?:dashboards?|automated?|automation|real[- ]time|auto(?:matic(?:ally)?)?)\b/i },
  { name: 'unbriefed technology or hardware', pattern: /\b(?:hardware|devices?|sensors?|nfc|microchips?|leds?|screens?|interfaces?|platforms?)\b/i },
  { name: 'interactive activation or format', pattern: /\b(?:interactive|filters?|pop[- ]?ups?|roadshows?|installations?|voting|polls?|user[- ]generated)\b/i },
  { name: 'discount, offer, or reward', pattern: /\b(?:discounts?|coupons?|promotions?|giveaways?|prizes?|rewards?|cashback|free\s+(?:offer|trial|item|delivery)|at no cost|cost[- ]free)\b/i },
  { name: 'unsupported guarantee or superlative', pattern: /\b(?:guaranteed?|number\s*one|#1|best[- ]selling|award[- ]winning|proven|certified|patented|clinically tested)\b/i },
  { name: 'unsupported product performance or sustainability claim', pattern: /\b(?:waterproof|recycled|recyclable|organic|carbon[- ]neutral|zero[- ]emission|kills?\s+\d+|up to\s+\d+\s?%)\b/i },
  { name: 'unsupported quantified claim', pattern: /\b\d+(?:\.\d+)?\s?(?:%|x\b|times\b|minutes?\b|hours?\b|days?\b|weeks?\b|months?\b|years?\b)/i },
]

const NEGATION = /(?:\bno\b|\bnot\b|\bwithout\b|\bdon't\b|\bdo not\b|\bdoesn't\b|\bdoes not\b|\bnever\b|\bunsupported\b|\bunverified\b|\bunbriefed\b|لا|لم|لن|بدون|غير\s+مذكور|غير\s+موثق)/i

function hasAffirmativeMatch(text: string, pattern: RegExp): boolean {
  const matcher = new RegExp(pattern.source, pattern.flags.replace('g', '').replace('y', '') + 'g')
  for (const match of text.matchAll(matcher)) {
    const start = match.index ?? 0
    const end = start + match[0].length
    const surrounding = text.slice(Math.max(0, start - 70), Math.min(text.length, end + 50))
    if (!NEGATION.test(surrounding)) return true
  }
  return false
}

export function findGroundingViolations(
  context: CanonicalContext | null | undefined,
  outputText: string,
): string[] {
  if (!context) return []
  return GROUNDING_RULES
    .filter(rule =>
      hasAffirmativeMatch(outputText, rule.pattern)
      && !hasAffirmativeMatch(context.rawBrief, rule.pattern),
    )
    .map(rule => rule.name)
}

export function validateStrategicGrounding(
  context: CanonicalContext | null | undefined,
  outputText: string,
  label: string,
): void {
  if (!context) return
  const violations = findGroundingViolations(context, outputText)
  if (violations.length) {
    throw new Error(`${label}: output contains unsupported or unbriefed content: ${violations.join(', ')}.`)
  }
}
