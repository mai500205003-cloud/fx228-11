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
  const groundedFacts = facts.filter(fact =>
    !hasExplicitlyProhibitedMention(context, fact)
    && !findGroundingViolations(context, fact).length
  )
  if (groundedFacts.length) return groundedFacts.join(' | ')
  const groundedLines = context.rawBrief
    .split(/\r?\n/)
    .filter(line => !NEGATION.test(line))
    .filter(line => !hasExplicitlyProhibitedMention(context, line))
    .filter(line => !findGroundingViolations(context, line).length)
    .join(' | ')
  return groundedLines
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
  { name: 'QR technology', pattern: /\bqr(?:\s*code)?s?\b|رموز?\s*(?:QR|استجابة\s+سريعة)/i },
  { name: 'augmented reality', pattern: /\bar\b|augmented reality|realidad aumentada|واقع معزز/i },
  { name: 'virtual reality', pattern: /\bvr\b|virtual reality|realidad virtual|واقع افتراضي/i },
  { name: 'application or software', pattern: /\b(?:apps?|applications?|software|websites?|web-based|mobile-first)\b|تطبيق(?:ات)?|برمجيات|مواقع?\s+إلكترونية?/i },
  { name: 'dashboard or automation', pattern: /\b(?:dashboards?|automated?|automation|real[- ]time|auto(?:matic(?:ally)?)?)\b|لوحات\s+التحكم|أتمتة|آلي/i },
  { name: 'unbriefed technology or hardware', pattern: /\b(?:hardware|devices?|sensors?|nfc|microchips?|leds?|screens?|interfaces?|(?:digital|online|software)\s+platforms?)\b|أجهزة|مستشعرات|حساسات|شاشات|واجهات|منصات?\s+(?:رقمية|إلكترونية)/i },
  { name: 'interactive activation or format', pattern: /\b(?:interactive|filters?|pop[- ]?ups?|roadshows?|installations?|voting|polls?|user[- ]generated)\b|تفاعلي|تفاعلية|تصويت|استطلاعات|تركيبات/i },
  { name: 'discount, offer, or reward', pattern: /\b(?:discounts?|coupons?|promotions?|giveaways?|prizes?|rewards?|cashback|free\s+(?:offer|trial|item|delivery)|at no cost|cost[- ]free)\b|خصم(?:ات)?|كوبونات|عروض\s+ترويجية|هدايا|جوائز|مكافآت|استرداد\s+نقدي|مجاني/i },
  { name: 'unsupported financial return or recurring benefit', pattern: /\b(?:interest(?:\s+rate)?|yield|returns?|dividends?|cashback|gift|bonus|payout|monthly\s+(?:payment|benefit|gift|bonus)|recurring\s+(?:payment|benefit|payout))\b|الفائدة|الفايدة|العائد|عوائد|أرباح|ارباح|مكافأة|هدية|مردود|ربح/iu },
  { name: 'unbriefed group-ordering capability', pattern: /\b(?:send[- ]now button|one[- ]tap group order|group[- ]ordering (?:feature|tool|interface)|(?:automatically|auto) (?:combine|merge) (?:multiple )?(?:orders?|meals?)|combine(?:s|d)? (?:multiple )?(?:orders?|meals?) into one|(?:combined|composite|single shared)\s+(?:meal|dish|order))\b|زر.{0,20}أرسل\s+الآن|(?:وجبة|طلب)\s+(?:مركبة|موحدة|مجتمعة)/iu },
  { name: 'unbriefed transit route, stop, or navigation', pattern: /\b(?:next|nearest|upcoming)\s+(?:(?:bus|rail|train)\s+)?stop\b|\b(?:adds?|routes?|navigates?|directs?)\b.{0,60}\b(?:stop|destination|itinerary|route)\b|\b(?:bus|train|rail|transit)\s+route\s+(?:to|through)\b|\b(?:app|map|route planner|navigation feature)\b.{0,50}\b(?:guides?|navigates?|directs?|routes?|takes?)\b.{0,30}\b(?:to|toward|through)\b|(?:المحطة\s+(?:القادمة|التالية)|(?:أضف|يضيف|تضيف|يضيفون)\s+(?:محطة|وجهة).{0,40}(?:مسار|خط\s+السير|الرحلة)|مسار\s+(?:الحافلة|القطار).{0,30}(?:إلى|نحو)|(?:التطبيق|الخريطة|ميزة\s+الملاحة).{0,40}(?:يوجه|يرشد|ينقل|يأخذ|يدلك).{0,30}(?:إلى|نحو))/iu },
  { name: 'unbriefed corporate sponsorship', pattern: /\b(?:employers?|companies|corporate sponsors?)\b.{0,50}\b(?:sponsor(?:s|ed|ing)?|sponsorship)\b|\b(?:sponsor(?:s|ed|ing)?|sponsorship)\b.{0,50}\b(?:employers?|companies|volunteers?|pantry|shifts?|clips?|badges?)\b|(?:أصحاب العمل|الشركات|المؤسسات).{0,50}(?:ترعى|تمول|تدعم)\b.{0,30}(?:ال)?(?:متطوعين|ورديات|ساعات|شارات|مقاطع)/iu },
  { name: 'unsupported community impact claim', pattern: /\b(?:every|each)\s+(?:volunteer\s+)?(?:clip|hour|shift|contribution)\s+(?:keeps?|ensures?)\s+(?:the\s+)?pantry\s+(?:running|open|stocked|supplied)\b|(?:كل\s+(?:ساعة|وردية|مساهمة|شارة|مقطع).{0,35}(?:يبقي|تُبقي|يُبقي|يضمن|تضمن).{0,30}(?:المخزن|المستودع|المطبخ)\s+(?:يعمل|مستمراً|ممتلئاً|مفتوحاً))/iu },
  { name: 'unbriefed community facility or placement', pattern: /\b(?:(?:digital|online|web[- ]based)\s+)?(?:community|volunteer|pantry)\s+(?:notice\s+)?board\b|\b(?:shift[- ]swap|sign[- ]up)\s+(?:hub|service|board)\b|\b(?:volunteer|pantry|supply|collection)\s+station\b|\b(?:board|sign)\s+(?:on|at)\s+(?:a\s+)?(?:lamppost|streetlight)\b|\b(?:food[- ]pantry|community pantry|pantry)\s+(?:is\s+)?(?:located|based|positioned)\s+(?:at|on|in|near)\b|(?:لوحة\s+(?:المجتمع|المتطوعين|المخزن).{0,25}(?:على|فوق)\s+(?:عمود|مصباح)\s+(?:إنارة|شارع)|محطة\s+(?:للمتطوعين|داخل\s+(?:المخزن|المستودع))|مركز\s+(?:تسجيل|تطوع)|منصة\s+(?:للمتطوعين|المخزن)|(?:يقع|تقع)\s+(?:المخزن|المستودع|المطبخ).{0,25}(?:في|ب|على))/iu },
  { name: 'price, fee, or currency claim', pattern: /(?:[$€£]\s*[\d٠-٩]+(?:[.,٫][\d٠-٩]+)?|\b(?:USD|EUR|GBP|SAR|AED|KWD|EGP)\s*[\d٠-٩]+(?:[.,٫][\d٠-٩]+)?|[\d٠-٩]+(?:[.,٫][\d٠-٩]+)?\s*(?:USD|EUR|GBP|SAR|AED|KWD|EGP|dollars?|euros?|pounds?|riyals?|dirhams?|dinars?|جنيه(?:اً)?|ريال|دولار|درهم|دينار))/i },
  { name: 'named social or messaging channel', pattern: /\b(?:instagram|tiktok|facebook|youtube|snapchat|whatsapp|telegram)\b|إنستغرام|انستغرام|تيك\s*توك|فيسبوك|يوتيوب|سناب\s*شات|واتساب|تليغرام|تلغرام/i },
  { name: 'unbriefed service or loyalty mechanism', pattern: /\b(?:subscriptions?|memberships?|loyalty\s+programs?|referral\s+programs?|pick[- ]?up|delivery)\b|اشتراكات|عضويات|برنامج\s+ولاء|برامج\s+ولاء|توصيل/i },
  { name: 'unsupported guarantee or superlative', pattern: /\b(?:guaranteed?|number\s*one|#1|best(?:[- ]in[- ]class|[- ]selling)?|better than (?:any|all)|fastest|greatest|the only|unmatched|always|every time|without fail|never (?:misses|fails)|award[- ]winning|proven|certified|patented|clinically tested)\b|مضمون|الأفضل|افضل|أحسن|احسن|أقوى|اقوى|أسرع|اسرع|رقم\s+واحد|الأكثر\s+مبيعاً|الأول|الوحيد|دائماً|دايماً|دايما|كل\s+مرة|أحلى\s+من\s+(?:أي|كل)\s+(?:حاجة|شيء)|ما\s+بيخيب|ما\s+يفوّت|ما\s+يفوت|لا\s+يفوّت|لا\s+يفوت|مثبت|معتمد|حاصل\s+على\s+براءة|مختبر\s+سريرياً/i },
  { name: 'unsupported product performance or sustainability claim', pattern: /\b(?:waterproof|recycled|recyclable|organic|carbon[- ]neutral|zero[- ]emission|kills?\s+\d+|up to\s+\d+\s?%)\b|مقاوم\s+للماء|معاد\s+تدويره|قابل\s+لإعادة\s+التدوير|عضوي|محايد\s+كربونياً|صفر\s+انبعاثات|يقتل\s+[\d٠-٩]+|حتى\s+[\d٠-٩]+\s?[%٪]/i },
  { name: 'unsupported quantified claim', pattern: /\b\d+(?:\.\d+)?\s?(?:%|x\b|times\b|minutes?\b|hours?\b|days?\b|weeks?\b|months?\b|years?\b)|[\d٠-٩]+(?:[.,٫][\d٠-٩]+)?\s?(?:[%٪]|مرات|ثوانٍ|ثانية|دقائق?|ساعات?|أيام|أسابيع|أشهر|سنوات|سنين)/i },
  { name: 'unbriefed menu item or dish', pattern: /\b(?:moussaka|koshari|molokhia|foul|falafel|fatta|tagine|kebab|kofta|shawarma|mandi|kabsa|machboos|biryani|pizza|burger|sushi|pasta)\b|(?<![\p{L}\p{N}])(?:و|ف)?(?:ال)?(?:مسقعة|كشري|ملوخية|فول|طعمية|فتة|طاجن|كباب|كفتة|شاورما|مندي|كبسة|مجبوس|برياني|برجر|بيتزا)(?![\p{L}\p{N}])/iu },
  { name: 'unbriefed product, container, or campaign prop', pattern: /\b(?:bottles?|(?:drink|beverage|soda|juice)\s+cans?|cans?\s+of\s+[a-z]|cartons?|jars?|mugs?|cups?|keys?|story cards?|badges?|stickers?|tokens?|tickets?|paper ?clips?|refrigerators?|fridges?|computers?|printers?)\b|(?<![\p{L}\p{N}])(?:و|ف)?(?:ال)?(?:زجاجة|زجاجات|علبة|علب|عبوة|عبوات|أكواب|كوب|مفتاح(?:اً|ا)?|مفاتيح|بطاقة(?:\s+قصصية)?|بطاقات(?:\s+قصصية)?|كارت|كروت|شارة|شارات|ملصق|ملصقات|قسيمة|قسائم|تذكرة|تذاكر|مشبك\s+ورق|ثلاجة|ثلاجات|كمبيوتر|كمبيوترات|حاسوب|طابعة|طابعات)(?![\p{L}\p{N}])/iu },
  { name: 'unbriefed hashtag or named campaign', pattern: /#(?![0-9A-Fa-f]{3,8}\b)(?!1\b)[\p{L}_][\p{L}\p{N}_]*|[“"][^”"]{1,60}\b(?:campaign|challenge|initiative)\b[^”"]{0,30}[”"]|[“"][^”"]{1,60}[”"]\s+(?:campaign|challenge|initiative)\b|(?:campaign|challenge|initiative)\s+(?:called|named|titled)\s+[“"][^”"]{1,60}[”"]|(?:حملة|مبادرة|تجربة)\s*(?:بعنوان|باسم|اسمها|تسمى)?\s*[«“"][^»”"]{1,60}[»”"]/iu },
  { name: 'unsupported health or efficacy claim', pattern: /\b(?:health benefits?|healthy choice|boosts? (?:your )?immunity|cures?\s+(?:cancer|disease|illness|condition|symptoms?)|treats?\s+(?:cancer|disease|illness|condition|symptoms?|allergies)|heals?\s+(?:wounds?|illness|disease)|clinically proven)\b|(?<![\p{L}\p{N}])(?:فوائد?\s+صحي(?:ة|ه)|مفيد(?:ة)?\s+صحياً|يعالج\s+(?:مرض|أمراض|حساسية|أعراض|التهاب)|تعالج\s+(?:مرض|أمراض|حساسية|أعراض|التهاب)|يقوي\s+المناعة|يعزز\s+المناعة)(?![\p{L}\p{N}])/iu },
  { name: 'unsupported product composition or ingredient claim', pattern: /\b(?:ingredients?|fruit content|fruit percentage|juice content)\b|(?<![\p{L}\p{N}])(?:مكونات(?:\s+محددة)?|نسبة\s+الفاكهة)(?![\p{L}\p{N}])/iu },
  { name: 'unsupported employment or income outcome', pattern: /\b(?:job placement|guaranteed employment|employment outcome|job offer|secure a job|find a job|salary\s+(?:of|is|from|up to)|income\s+(?:of|is|from|up to)|earnings?\s+(?:of|from))\b|(?<![\p{L}\p{N}])(?:وعد\s+بوظيفة|الحصول\s+على\s+وظيفة|فرصة\s+عمل|توظيف\s+(?:مضمون|مباشر)|وظيفة\s+(?:مضمونة|بعد\s+التدريب)|راتب\s+(?:محدد|شهري|مضمون)|رواتب\s+(?:محددة|مضمونة)|دخل\s+(?:محدد|شهري|ثابت|مضمون))(?![\p{L}\p{N}])/iu },
  { name: 'unbriefed operational detail', pattern: /\b(?:opening hours?|hours of operation|eligibility rules?|pantry locations?|impact totals?|donation requirements?|street address)\b|ساعات\s+العمل|مواعيد\s+الفتح|شروط\s+الأهلية|قواعد\s+الاستحقاق|مواقع?\s+المخازن|إحصاءات?\s+الأثر|إجمالي\s+المستفيدين|متطلبات?\s+التبرع|عنوان(?:ه|ها|هم)?/i },
]

const NEGATION = /(?:\bno\b|\bnot\b|\bwithout\b|\bdon't\b|\bdo not\b|\bdoesn't\b|\bdoes not\b|\bnever\b|\bunsupported\b|\bunverified\b|\bunbriefed\b|لا|لم|لن|بدون|مش|مو|مفيش|مافيش|ممنوع|محظور|غير\s+مذكور|غير\s+موثق)/i
const GROUNDING_NEGATION = /(?:\b(?:do\s+not|don't|must\s+not|mustn't|should\s+not|shouldn't|never|no|not|without|avoid|exclude|prohibit(?:ed)?)\b|(?:^|[^\p{L}\p{N}])(?:لا|لم|لن|بدون|مش|مو|مفيش|مافيش|ممنوع|محظور|غير\s+(?:مسموح|متاح)|ما\s+(?:تضيفش|تستخدمش|تخترعش|تقدمش|تقولش|تعلنش|نضيفش|نستخدمش|نخترعش|نقدمش|نقولش|تضيف|تستخدم|تخترع|تقدم|تعد|تقول|تعلن)|ما(?:تضيفش|تستخدمش|تخترعش|تقدمش|تقولش))(?=$|[^\p{L}\p{N}]))/giu
const GROUNDING_UNCERTAINTY = /(?:\b(?:unsupported|unverified|unbriefed|unknown|unavailable|unconfirmed)\b|غير\s+(?:مذكور|موثق|مؤكد))/giu
const GROUNDING_BOUNDARY = /[.!?;:\n\r،؛]|\b(?:but|however|yet)\b|لكن|مع\s+ذلك/gi

function lastBoundaryEnd(text: string, before: number): number {
  const prefix = text.slice(0, before)
  let end = 0
  for (const boundary of prefix.matchAll(GROUNDING_BOUNDARY)) {
    end = (boundary.index ?? 0) + boundary[0].length
  }
  return end
}

function nextBoundaryStart(text: string, after: number): number {
  const suffix = text.slice(after)
  const boundary = GROUNDING_BOUNDARY.exec(suffix)
  GROUNDING_BOUNDARY.lastIndex = 0
  return boundary ? after + (boundary.index ?? 0) : text.length
}

function isNegatedMatch(text: string, start: number, end: number, includeUncertainty: boolean): boolean {
  const prefix = text.slice(lastBoundaryEnd(text, start), start)
  const markerPattern = includeUncertainty
    ? new RegExp(`${GROUNDING_NEGATION.source}|${GROUNDING_UNCERTAINTY.source}`, 'giu')
    : GROUNDING_NEGATION
  const negations = [...prefix.matchAll(markerPattern)]
  markerPattern.lastIndex = 0
  const marker = negations[negations.length - 1]
  if (marker) {
    const following = prefix.slice((marker.index ?? 0) + marker[0].length)
    const markerText = marker[0].trim()
    if (!/^not\s+only\b/i.test(`${markerText}${following}`) && !/^no\s+(?:later|more)\s+than\b/i.test(`${markerText}${following}`)) {
      const wordCount = following.match(/[\p{L}\p{N}]+/gu)?.length ?? 0
      const coordinatedProhibition = /^(?:(?:do\s+not|don't|must\s+not|mustn't|should\s+not|shouldn't|never)\b|لا|لم|لن)$/i.test(markerText)
      if (wordCount <= (coordinatedProhibition ? 16 : 6)) return true
    }
  }

  const suffix = text.slice(end, nextBoundaryStart(text, end))
  const explicitSuffix = /^\s*(?:(?:is|are|was|were|has|have|had|will be|must be)\s+)?(?:not\s+(?:allowed|permitted|authorized|authorised|provided|available|confirmed|verified|supported|to\s+be\s+used)|prohibited|forbidden|غير\s+(?:مسموح|متاح)|ممنوع|محظور)/i.test(suffix)
  const uncertaintySuffix = includeUncertainty && /^(?:\s*(?:(?:is|are|was|were)\s+)?(?:unsupported|unverified|unbriefed|unknown|unavailable|unconfirmed|غير\s+(?:مذكور|موثق|مؤكد)))/i.test(suffix)
  return explicitSuffix || uncertaintySuffix
}

function flattenGroundingOutput(value: unknown): string {
  if (typeof value === 'string') return value
  if (Array.isArray(value)) return value.map(flattenGroundingOutput).filter(Boolean).join('\n')
  if (value && typeof value === 'object') {
    return Object.values(value).map(flattenGroundingOutput).filter(Boolean).join('\n')
  }
  return ''
}

interface GroundingMatch {
  term: string
  start: number
  end: number
  negated: boolean
}

function findMatches(text: string, pattern: RegExp, includeUncertainty: boolean): GroundingMatch[] {
  const matcher = new RegExp(pattern.source, pattern.flags.replace(/[gy]/g, '') + 'g')
  return [...text.matchAll(matcher)].map(match => {
    const start = match.index ?? 0
    const end = start + match[0].length
    return {
      term: match[0],
      start,
      end,
      negated: isNegatedMatch(text, start, end, includeUncertainty),
    }
  })
}

function normalizeGroundingTerm(value: string): string {
  const normalized = value.normalize('NFKC').toLocaleLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim()
  if (normalized === 'خصومات') return 'خصم'
  if (normalized === 'مكافآت') return 'مكافأة'
  return normalized.split(' ').map(term =>
    term.length > 3 && term.endsWith('s') && !term.endsWith('ss') ? term.slice(0, -1) : term
  ).join(' ')
}

function authorizationText(context: CanonicalContext): string {
  let text = context.rawBrief
  for (const competition of context.competition) {
    if (competition) text = text.replace(competition, '')
  }
  return text
}

function isCompetitiveReference(
  outputText: string,
  match: GroundingMatch,
  rule: RegExp,
  competition: string[],
): boolean {
  const sentenceStart = lastBoundaryEnd(outputText, match.start)
  const prefix = outputText.slice(Math.max(sentenceStart, match.start - 90), match.start)
  const competitiveUse = /(?:competitors?|rivals|other\s+(?:brands?|agencies|companies)|المنافس(?:ون|ة|ين)?)(?:\s+[\p{L}\p{N}-]+){0,4}\s+(?:use|offer|feature|sell|have|include|يعتمدون|يستخدمون|تستخدم|يقدمون)\s*$/iu
  if (!competitiveUse.test(prefix)) return false
  const term = normalizeGroundingTerm(match.term)
  return competition.some(value =>
    findMatches(value, rule, true).some(source =>
      !source.negated && normalizeGroundingTerm(source.term) === term
    )
  )
}

function hasMenuContext(text: string, match: GroundingMatch): boolean {
  const surrounding = textAroundMatch(text, match, 120)
  if (/(?:فول\s+(?:ال)?تراث|مقلاة\s+فول)/u.test(surrounding)
      && !/(?:مطعم|منيو|طبق|وجبة|غداء|فطور|عشاء|restaurant|menu|dish|meal|food)/iu.test(surrounding)) {
    return false
  }
  if (isExplicitMetaphor(surrounding) && !/\b(?:serve|sell|offer|order|buy|select|tap|click|menu includes)\b|(?:يقدم|تقدم|يبيع|يطلب|يختار|اختيار|أيقونة|زر|تطبيق)/iu.test(surrounding)) {
    return false
  }
  return /\b(?:menu|dishes?|food|meals?|eat|serve|order|lunch|dinner|breakfast|restaurant|cuisine|plate|recipe)\b|(?<![\p{L}\p{N}])(?:ال)?(?:مطعم|منيو|طبق(?:ه|ها|هم)?|أطباق|وجبة|وجبات|وجبت(?:ه|ها|هم)|غداء|فطور|عشاء|سفرة|يأكل|تأكل|يتناول|تناول|يطلب|يقدم|يطبخ|طعام(?:ه|ها|هم)?|مأكولات|مطبخ|أيقونة\s+طعام)/iu.test(surrounding)
}

function textAroundMatch(text: string, match: GroundingMatch, window = 100): string {
  const sentenceBoundary = /[.!?\n\r]/g
  const prefixMatches = [...text.slice(0, match.start).matchAll(sentenceBoundary)]
  const lastSentenceBoundary = prefixMatches[prefixMatches.length - 1]
  const start = Math.max(
    lastSentenceBoundary ? (lastSentenceBoundary.index ?? 0) + lastSentenceBoundary[0].length : 0,
    match.start - window,
  )
  const suffix = text.slice(match.end)
  const nextSentenceBoundary = sentenceBoundary.exec(suffix)
  const end = Math.min(
    nextSentenceBoundary ? match.end + (nextSentenceBoundary.index ?? 0) : text.length,
    match.end + window,
  )
  return text.slice(start, end)
}

function isExplicitMetaphor(text: string): boolean {
  return /\b(?:metaphor(?:ical|ically)?|symbolic|symbolizes?|symbolises?|as if|visual analogy)\b|(?:استعارة|مجاز|تشبيه|رمز\s+بصري|يرمز\s+إلى|ترمز\s+إلى|كأن(?:ه|ها)?|تشبه|يشبه)/iu.test(text)
}

function hasConcreteFeatureAction(text: string): boolean {
  return /\b(?:app|button|interface|install|create|build|open|launch|provide|offer|add|automatically|tap|click|send|merge|combine|guide|navigate|direct|route|locate)\b|(?:تطبيق|زر|واجهة|يثبت|ينشئ|يفتح|يوفر|يقدم|يضيف|يضغط|يرسل|أرسل|يدمج|يجمع|يوجه|يرشد|ينقل|يأخذ|يدلك|يقع|تقع)/iu.test(text)
}

function hasFinancialClaimContext(text: string, match: GroundingMatch): boolean {
  const surrounding = textAroundMatch(text, match)
  const financialAnchor = /\b(?:account|balance|deposit|loan|savings?|financial|money|cash|currency|payout|dividend|interest\s+rate)\b|(?:حساب|رصيد|إيداع|ايداع|قرض|مدخرات|فلوس|الفلوس|مال|نقد|مبلغ|تحويل|سحب)/iu.test(surrounding)
  const financialAction = /\b(?:pays?|paid|earns?|earned|credits?|credited|receives?|received|yields?|returns?|gives?|gift|bonus|benefit)\b|(?:يدفع|تدفع|يمنح|تمنح|يحصل|تحصل|يعود|يُضاف|يصرف|هدية|مكافأة|مردود)/iu.test(surrounding)
  const recurringBenefit = /\b(?:monthly|each month|every month|per month|recurring)\b|كل\s+شهر|شهري(?:اً|ا)?/iu.test(surrounding)
  const definitionAsMoney = /\binterest\b.{0,35}(?:=|means?|is)\s*.{0,35}\b(?:money|cash|gift|bonus)\b|(?:الفائدة|الفايدة).{0,20}(?:=|يعني|هي|هو).{0,35}(?:فلوس|الفلوس|مال|هدية|مكافأة)/iu.test(surrounding)
  return (financialAnchor && financialAction)
    || (financialAnchor && recurringBenefit)
    || definitionAsMoney
}

function hasFoodOrderingContext(text: string, match: GroundingMatch): boolean {
  const surrounding = textAroundMatch(text, match)
  const orderContext = /\b(?:orders?|meals?|food|restaurant|menu|delivery|group|friends?)\b|(?:طلبات?|طلب|وجبة|وجبات|طعام|مطعم|منيو|أكل|أصدقاء|الأصدقاء)/iu.test(surrounding)
  const capabilityContext = /\b(?:button|app|screen|interface|tap|click|send|merge|combine|automatically|one[- ]tap)\b|(?:زر|تطبيق|شاشة|واجهة|يضغط|يضيف|أيقونة|يرسل|أرسل|دمج|يجمع|تلقائي|آلي)/iu.test(surrounding)
  const combinedMealClaim = /\b(?:combined|composite|single shared)\s+(?:meal|dish|order)\b|(?:وجبة|طلب)\s+(?:مركبة|موحدة|مجتمعة)/iu.test(surrounding)
  return orderContext
    && (capabilityContext || combinedMealClaim)
    && (!isExplicitMetaphor(surrounding) || hasConcreteFeatureAction(surrounding))
}

function hasTransitRouteContext(context: CanonicalContext, text: string, match: GroundingMatch): boolean {
  const surrounding = textAroundMatch(text, match)
  const transitBrief = /\b(?:public[- ]transit|transit|bus|rail|train|transportation)\b|(?:نقل\s+عام|حافلات|قطار|مترو)/iu.test(context.rawBrief)
  const abstractDestination = /\b(?:next|nearest|upcoming)\s+(?:(?:bus|rail|train)\s+)?stop\s+(?:is|:)\s+(?:a\s+)?(?:new\s+)?(?:idea|hope|confidence|belonging|freedom|future|possibility|change|growth|dream|joy|clarity|connection|inspiration)\b|(?:المحطة\s+(?:القادمة|التالية))\s+(?:هي|تمثل)\s+(?:فكرة|الأمل|الثقة|المستقبل|الحرية|التغيير|النمو|الفرح|الوضوح|الإلهام)/iu.test(surrounding)
  return transitBrief
    && ((!isExplicitMetaphor(surrounding) && !abstractDestination)
      || hasConcreteFeatureAction(surrounding))
}

function hasCommunityOperationsContext(context: CanonicalContext, text: string, match: GroundingMatch): boolean {
  const surrounding = textAroundMatch(text, match)
  const communityBrief = /\b(?:nonprofit|food[- ]pantr(?:y|ies)|pantry|volunteer|community group)\b|(?:جمعية|مخزن\s+غذائي|مستودع\s+غذائي|متطوع|متطوعين|المخزن|المستودع)/iu.test(context.rawBrief)
  const communityOutput = /\b(?:pantry|volunteer|shift|employer|community|clip|hour)\b|(?:المخزن|المستودع|متطوع|ورديات|ساعة|أصحاب\s+العمل|المجتمع)/iu.test(surrounding)
  return communityBrief && communityOutput
}

function hasExplicitlyProhibitedMention(context: CanonicalContext, output: unknown): boolean {
  const outputText = flattenGroundingOutput(output)
  return GROUNDING_RULES.some(rule => {
    const outputMatches = findMatches(outputText, rule.pattern, false).filter(match => !match.negated)
    const prohibitedMatches = findMatches(context.rawBrief, rule.pattern, true).filter(match => match.negated)
    return outputMatches.some(match => prohibitedMatches.some(source =>
      normalizeGroundingTerm(source.term) === normalizeGroundingTerm(match.term)
    ))
  })
}

export function findGroundingViolations(
  context: CanonicalContext | null | undefined,
  output: unknown,
): string[] {
  if (!context) return []
  const outputText = flattenGroundingOutput(output)
  return GROUNDING_RULES
    .filter(rule => {
      const outputMatches = findMatches(outputText, rule.pattern, false).filter(match => !match.negated)
      if (!outputMatches.length) return false
      const authorizedMatches = findMatches(authorizationText(context), rule.pattern, true)
        .filter(match => !match.negated)
      const prohibitedMatches = findMatches(context.rawBrief, rule.pattern, true)
        .filter(match => match.negated)
      return outputMatches.some(match => {
        if (rule.name === 'unbriefed menu item or dish' && !hasMenuContext(outputText, match)) return false
        if (rule.name === 'unsupported financial return or recurring benefit' && !hasFinancialClaimContext(outputText, match)) return false
        if (rule.name === 'unbriefed group-ordering capability' && !hasFoodOrderingContext(outputText, match)) return false
        if (rule.name === 'unbriefed transit route, stop, or navigation' && !hasTransitRouteContext(context, outputText, match)) return false
        if (rule.name === 'unbriefed corporate sponsorship'
            && !hasCommunityOperationsContext(context, outputText, match)) return false
        if (rule.name === 'unsupported community impact claim'
            && !hasCommunityOperationsContext(context, outputText, match)) return false
        if (rule.name === 'unbriefed community facility or placement'
            && (!hasCommunityOperationsContext(context, outputText, match)
              || (isExplicitMetaphor(textAroundMatch(outputText, match))
                && !hasConcreteFeatureAction(textAroundMatch(outputText, match))))) return false
        if (rule.name === 'unbriefed product, container, or campaign prop'
            && isExplicitMetaphor(textAroundMatch(outputText, match))
            && !/\b(?:hold|holds|held|carry|carries|carried|place|places|placed|install|installs|installed|display|displays|displayed|use|uses|used|wear|wears|wore|print|prints|printed|attach|attaches|attached|scan|scans|scanned)\b|(?:يمسك|يحمل|يضع|يثبت|يعرض|يستخدم|يرتدي|يطبع|يلصق|يمسح)/iu.test(textAroundMatch(outputText, match))) return false
        if (isCompetitiveReference(outputText, match, rule.pattern, context.competition)) return false
        const term = normalizeGroundingTerm(match.term)
        const explicitlyProhibited = prohibitedMatches.some(source =>
          normalizeGroundingTerm(source.term) === term
        )
        const explicitlyAuthorized = authorizedMatches.some(source =>
          normalizeGroundingTerm(source.term) === term
        )
        return explicitlyProhibited || !explicitlyAuthorized
      })
    })
    .map(rule => rule.name)
}

export function validateStrategicGrounding(
  context: CanonicalContext | null | undefined,
  output: unknown,
  label: string,
): void {
  if (!context) return
  const violations = findGroundingViolations(context, output)
  if (violations.length) {
    throw new Error(`${label}: output contains unsupported or unbriefed content: ${violations.join(', ')}.`)
  }
}
