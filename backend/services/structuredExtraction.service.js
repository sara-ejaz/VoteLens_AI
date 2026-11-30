import { config } from '../config/env.js'
import { HttpError } from '../utils/httpError.js'
import { assertResearchProvidersConfigured } from './providerStatus.service.js'

const legalStatuses = ['Allegation', 'Under Investigation', 'Charged', 'Pending', 'Convicted', 'Acquitted', 'Dismissed', 'Appealed', 'Overturned', 'Unable to Verify']
const categories = ['candidateIdentity', 'education', 'politicalHistory', 'achievements', 'legalHistory', 'assets', 'manifestoAndPromises', 'politicalIssueFocus']
const claimSchema = {
  type: 'object',
  properties: {
    text: { type: 'string' }, sourceId: { type: 'string' }, kind: { type: 'string' },
    legalStatus: { type: 'string', enum: legalStatuses }, statusAsOf: { type: 'string' }, caseTitle: { type: 'string' }, court: { type: 'string' },
    caseCategory: { type: 'string' }, filingDate: { type: 'string' }, outcome: { type: 'string' },
    issue: { type: 'string' }, discussionFrequency: { type: 'string' },
  },
  additionalProperties: false,
  required: ['text', 'sourceId', 'kind'],
}
const responseSchema = {
  type: 'object', properties: Object.fromEntries(categories.map((key) => [key, { type: 'array', items: claimSchema }])), required: categories, additionalProperties: false,
}

function notFoundReport() {
  return Object.fromEntries(categories.map((key) => [key, 'Not found in retrieved sources']))
}

function createPrompt(sources, candidateName) {
  return `Extract evidence for a public-interest candidate research report. Candidate: ${candidateName}. Use ONLY supplied source records; do not use prior knowledge or infer facts, quotes, dates, cases, amounts, outcomes or achievements. Return claims only when the exact statement is supported by its sourceId. Do not merge people with similar names; if identity is ambiguous, leave identity claims empty. A legal allegation is not proof; distinguish allegations from court-confirmed outcomes and never call an allegation a conviction. For legalHistory, legalStatus must be one of: ${legalStatuses.join(', ')}. legalStatus describes only what the cited source states; set statusAsOf to that source's date for the status when available. If a source reports a conviction or charge but other supplied sources report an appeal, acquittal or overturned judgment, report each as a separate claim from its own source. Never assume a case is still pending or a conviction still stands; when the current status is not clearly stated, use 'Unable to Verify'. Keep promises, policies, statements and documented achievements distinct using kind. Include assets only when publicly disclosed. Include discussionFrequency only when source evidence supports a frequency count. Omit unsupported optional fields. Return all required categories as arrays; use [] when no evidence is present. Source records: ${JSON.stringify(sources.map(({ sourceId, title, url, content }) => ({ sourceId, title, url, content })))}`
}

function normalizeClaims(extracted, sources) {
  const sourceMap = new Map(sources.map((source) => [source.sourceId, source]))
  return Object.fromEntries(categories.map((key) => {
    const seen = new Set()
    const claims = extracted[key].flatMap((claim) => {
      if (!claim || typeof claim.text !== 'string' || !claim.text.trim()) return []
      const source = sourceMap.get(claim.sourceId)
      if (!source) return []
      const text = claim.text.trim()
      const identity = `${source.sourceId}\u0000${text}`
      if (seen.has(identity)) return []
      seen.add(identity)
      return [{
        ...claim,
        text,
        sourceId: source.sourceId,
        sourceUrl: source.url,
        sourceTitle: source.title,
        publisher: source.publisher,
        publicationDate: source.publicationDate,
        retrievedAt: source.retrievedAt,
        ...(key === 'legalHistory' ? { legalStatus: legalStatuses.includes(claim.legalStatus) ? claim.legalStatus : 'Unable to Verify', allegationIsProvenFact: false } : {}),
      }]
    })
    return [key, claims.length ? claims : 'Not found in retrieved sources']
  }))
}

// Shared Gemini JSON request: one attempt, bounded by timeoutMs, provider errors mapped to safe HttpErrors.
// logContext must contain only non-sensitive counters (never prompts or keys).
export async function requestGeminiJson(prompt, schema, { fetchImpl, provider, timeoutMs, logContext = {}, label = 'extraction' }) {
  const requestBody = JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseMimeType: 'application/json', responseJsonSchema: schema } })
  const payloadBytes = Buffer.byteLength(requestBody)
  const requestStartedAt = Date.now()
  const url = `${provider.apiUrl.replace(/\/$/, '')}/${encodeURIComponent(provider.model)}:generateContent`
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetchImpl(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': provider.apiKey },
      body: requestBody,
      signal: controller.signal,
    })

    if (!response.ok) {
      console.warn('Gemini returned an error response', { status: response.status, ...logContext, payloadBytes })
      if (response.status === 429) throw new HttpError(503, 'GEMINI_RATE_LIMITED', 'Gemini rate limit reached. Please try again later.')
      if (response.status === 503) throw new HttpError(503, 'GEMINI_UNAVAILABLE', 'Gemini is temporarily unavailable. Please try again later.')
      if (response.status === 401 || response.status === 403) throw new HttpError(502, 'GEMINI_AUTH_FAILED', 'Gemini rejected the configured credentials.')
      throw new HttpError(502, 'GEMINI_REQUEST_FAILED', `Gemini ${label} failed (HTTP_${response.status}).`)
    }
    const payload = await response.json()
    const raw = payload?.candidates?.[0]?.content?.parts?.map((part) => part.text || '').join('')
    let parsed
    try { parsed = JSON.parse(raw) } catch { throw new HttpError(502, 'GEMINI_MALFORMED_RESPONSE', 'Gemini returned an invalid structured response.') }
    console.info(`Gemini ${label} request completed`, { ...logContext, payloadBytes, durationMs: Date.now() - requestStartedAt, httpStatus: response.status })
    return parsed
  } catch (error) {
    if (error.name === 'AbortError') {
      console.warn(`Gemini ${label} request timed out`, { ...logContext, payloadBytes, timeoutMs, durationMs: Date.now() - requestStartedAt })
      throw new HttpError(504, 'GEMINI_TIMEOUT', `Gemini ${label} timed out. Please try again.`)
    }
    if (error instanceof HttpError) throw error
    const networkCode = error.cause?.code
    console.error(`Gemini ${label} failed`, {
      reason: error.name || 'network_or_response_error',
      networkCode: typeof networkCode === 'string' && /^[A-Z0-9_]{1,32}$/.test(networkCode) ? networkCode : undefined,
      ...logContext,
      payloadBytes,
      durationMs: Date.now() - requestStartedAt,
    })
    throw new HttpError(502, 'GEMINI_UNAVAILABLE', `Gemini ${label} is temporarily unavailable.`)
  } finally {
    clearTimeout(timer)
  }
}

// Throws a safe HttpError unless Gemini is fully configured.
export function assertGeminiConfigured(provider = config.aiExtraction) {
  const { status, missing } = assertResearchProvidersConfigured(['structuredExtraction'])
  if (!provider.provider || !provider.apiUrl || !provider.apiKey || !provider.model) {
    throw new HttpError(503, 'RESEARCH_PROVIDER_NOT_CONFIGURED', 'Gemini extraction is not configured.', { missingProviders: missing, providers: status })
  }
  if (provider.provider.toLowerCase() !== 'gemini') throw new HttpError(503, 'UNSUPPORTED_AI_EXTRACTION_PROVIDER', 'AI_EXTRACTION_PROVIDER must be set to gemini.')
}

async function extractRequest(sources, { fetchImpl, provider, timeoutMs, candidateName }) {
  const extracted = await requestGeminiJson(createPrompt(sources, candidateName), responseSchema, {
    fetchImpl, provider, timeoutMs, logContext: { sourceCount: sources.length }, label: 'extraction',
  })
  if (!extracted || categories.some((key) => !Array.isArray(extracted[key]))) {
    throw new HttpError(502, 'GEMINI_MALFORMED_RESPONSE', 'Gemini response did not match the expected research structure.')
  }
  return normalizeClaims(extracted, sources)
}

export async function extractStructuredEvidence(sources, { fetchImpl = fetch, provider = config.aiExtraction, timeoutMs = config.requestTimeoutMs, candidateName = '' } = {}) {
  assertGeminiConfigured(provider)
  if (!Array.isArray(sources) || sources.length === 0) return notFoundReport()

  return extractRequest(sources, { fetchImpl, provider, timeoutMs, candidateName })
}
