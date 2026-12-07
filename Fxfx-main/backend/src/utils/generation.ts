export type GenerationLanguage = 'en' | 'ar'

export class InvalidProviderOutputError extends Error {
  readonly code = 'PROVIDER_OUTPUT_INVALID'
  readonly status = 502

  constructor(label: string, cause: unknown) {
    const detail = cause instanceof Error ? cause.message : 'Unexpected provider output.'
    super(`${label}: provider returned an invalid response. ${detail}`)
    this.name = 'InvalidProviderOutputError'
  }
}

export function resolveLanguage(text: string, requested?: string): GenerationLanguage {
  const letters = text.match(/[A-Za-z\u0600-\u06FF]/g) || []
  const arabicLetters = text.match(/[\u0621-\u064A\u066E-\u06D3\u06FA-\u06FC]/g) || []
  if (arabicLetters.length >= 3 && arabicLetters.length / Math.max(letters.length, 1) >= 0.2) {
    return 'ar'
  }
  return requested === 'ar' ? 'ar' : 'en'
}

export function assertLanguageMatch(value: unknown, language: GenerationLanguage, label: string): void {
  const strings: string[] = []
  const visit = (item: unknown) => {
    if (typeof item === 'string') strings.push(item)
    else if (Array.isArray(item)) item.forEach(visit)
    else if (item && typeof item === 'object') Object.values(item).forEach(visit)
  }
  visit(value)
  const text = strings.join(' ')
  const letters = text.match(/[A-Za-z\u0621-\u064A\u066E-\u06D3\u06FA-\u06FC]/g) || []
  const arabicLetters = text.match(/[\u0621-\u064A\u066E-\u06D3\u06FA-\u06FC]/g) || []
  const ratio = arabicLetters.length / Math.max(letters.length, 1)
  if (language === 'ar' && (arabicLetters.length < 3 || ratio < 0.12)) {
    throw new Error(`${label}: provider output does not match the requested Arabic language.`)
  }
  if (language === 'en' && ratio >= 0.2) {
    throw new Error(`${label}: provider output does not match the requested English language.`)
  }
}

function repairCommonJsonSyntax(input: string): string | undefined {
  if (input.length > 100_000) return undefined

  let repaired = ''
  const containers: string[] = []
  let inString = false
  let escaped = false
  let unclosedStringContainsContainerEnd = false
  let changed = false

  for (let index = 0; index < input.length; index++) {
    const character = input[index]
    if (inString) {
      repaired += character
      if (character === '}' || character === ']') unclosedStringContainsContainerEnd = true
      if (escaped) escaped = false
      else if (character === '\\') escaped = true
      else if (character === '"') {
        inString = false
        unclosedStringContainsContainerEnd = false
      }
      continue
    }

    if (character === '"') {
      inString = true
      repaired += character
    } else if (character === '{' || character === '[') {
      containers.push(character)
      repaired += character
    } else if (character === '}' || character === ']') {
      const expected = character === '}' ? '{' : '['
      if (containers.at(-1) !== expected) return undefined
      containers.pop()
      repaired += character
    } else if (character === ',') {
      let next = index + 1
      while (next < input.length && /\s/u.test(input[next])) next++
      if (input[next] === '}' || input[next] === ']') {
        changed = true
      } else if (next === input.length && containers.length > 0) {
        changed = true
      } else {
        repaired += character
      }
    } else {
      repaired += character
    }
  }

  if (inString) {
    if (escaped || unclosedStringContainsContainerEnd) return undefined
    repaired += '"'
    changed = true
  }
  while (containers.length) {
    const opener = containers.pop()
    repaired += opener === '{' ? '}' : ']'
    changed = true
  }

  return changed ? repaired : undefined
}

function parseJsonCandidate(candidate: string, label: string, incomplete: boolean): unknown {
  try {
    return JSON.parse(candidate)
  } catch {
    const repaired = repairCommonJsonSyntax(candidate)
    if (repaired !== undefined) {
      try {
        return JSON.parse(repaired)
      } catch {
        // The repair is intentionally syntax-only; invalid values and structures stay invalid.
      }
    }
    throw new Error(incomplete
      ? `${label}: provider returned incomplete JSON.`
      : `${label}: provider returned invalid JSON.`)
  }
}

export function parseJsonObject<T extends object>(text: string, label: string): T {
  const cleaned = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim()
  let parsed: unknown

  try {
    parsed = JSON.parse(cleaned)
  } catch {
    const start = cleaned.indexOf('{')
    if (start < 0) throw new Error(`${label}: provider response did not contain a JSON object.`)

    let depth = 0
    let quoted = false
    let escaped = false
    let end = -1
    for (let index = start; index < cleaned.length; index++) {
      const character = cleaned[index]
      if (quoted) {
        if (escaped) escaped = false
        else if (character === '\\') escaped = true
        else if (character === '"') quoted = false
        continue
      }
      if (character === '"') quoted = true
      else if (character === '{') depth++
      else if (character === '}' && --depth === 0) {
        end = index + 1
        break
      }
    }
    parsed = parseJsonCandidate(cleaned.slice(start, end < 0 ? undefined : end), label, end < 0)
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`${label}: provider response must be a JSON object.`)
  }
  return parsed as T
}

export function mergeCompletedFields<T extends Record<string, unknown>>(
  partial: T,
  completion: unknown,
): T {
  if (!completion || typeof completion !== 'object' || Array.isArray(completion)) return partial
  const completed = completion as Record<string, unknown>
  const merged = { ...partial }
  for (const [key, value] of Object.entries(completed)) {
    const current = (merged as Record<string, unknown>)[key]
    const currentValid = typeof current === 'string'
      ? !!current.trim()
      : Array.isArray(current)
        ? current.length > 0
        : !!current
    if (!currentValid && value !== undefined) (merged as Record<string, unknown>)[key] = value
  }
  return merged
}