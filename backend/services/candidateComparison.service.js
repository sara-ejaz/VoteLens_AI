import { config } from '../config/env.js'
import { HttpError } from '../utils/httpError.js'
import { normalizeCandidateName } from '../utils/requestValidation.js'
import { createCandidateResearch } from './candidateResearch.service.js'
import { legalStatuses } from './legalHistory.service.js'
import { getResearchReport } from './researchStore.service.js'
import { assertGeminiConfigured, requestGeminiJson } from './structuredExtraction.service.js'

// The eight existing research categories, in report order, with comparison labels.
export const comparisonCategories = Object.freeze([
  ['candidateIdentity', 'Identity'],
  ['education', 'Education'],
  ['politicalHistory', 'Political History'],
  ['achievements', 'Achievements'],
  ['legalHistory', 'Legal History'],
  ['assets', 'Assets'],
  ['manifestoAndPromises', 'Promises'],
  ['politicalIssueFocus', 'Issue Focus'],
])
const categoryKeys = comparisonCategories.map(([key]) => key)
const categoryLabels = Object.fromEntries(comparisonCategories)
const sideLabels = { a: 'Politician A', b: 'Politician B' }

// ---------- Freshness ----------
// Claims older than these thresholds are flagged as possibly outdated. Legal statuses and asset
// declarations change often (appeals, annual declarations), so they use a shorter window.
export const staleAfterMonths = Object.freeze({ legalHistory: 12, assets: 12, default: 24 })
const MONTH_MS = 30.44 * 24 * 60 * 60 * 1000

function parseDate(value) {
  if (typeof value !== 'string' || !value.trim()) return null
  const time = Date.parse(value)
  return Number.isFinite(time) ? time : null
}

// Legal statuses and asset declarations describe a point in time. When a claim has no date, the most recent
// year mentioned in its own text (e.g. "sentenced in 2018") bounds how current it can be. Not used for other
// categories, where years such as a birth year say nothing about staleness.
const yearFallbackCategories = new Set(['legalHistory', 'assets'])

function latestMentionedYear(claim) {
  const text = [claim.text, claim.outcome, claim.caseTitle].filter((value) => typeof value === 'string').join(' ')
  const years = [...text.matchAll(/\b(19[5-9]\d|20\d{2})\b/g)].map((match) => Number(match[1]))
  return years.length ? Math.max(...years) : null
}

export function claimFreshness(claim, category, referenceTime = Date.now()) {
  const thresholdMonths = staleAfterMonths[category] || staleAfterMonths.default
  const basis = category === 'legalHistory' && parseDate(claim.statusAsOf) != null ? 'statusAsOf' : 'publicationDate'
  const time = parseDate(claim[basis])
  if (time == null) {
    const year = yearFallbackCategories.has(category) ? latestMentionedYear(claim) : null
    // Measured from the end of the mentioned year, so this only flags claims that are clearly old.
    const ageMonths = year == null ? null : Math.floor((referenceTime - Date.UTC(year, 11, 31)) / MONTH_MS)
    if (ageMonths != null && ageMonths >= thresholdMonths) return { status: 'possibly_outdated', basis: 'mentionedYear', date: String(year), ageMonths, thresholdMonths }
    return { status: 'undated', basis: null, date: null, ageMonths: null, thresholdMonths }
  }
  const ageMonths = Math.max(0, Math.floor((referenceTime - time) / MONTH_MS))
  return { status: ageMonths >= thresholdMonths ? 'possibly_outdated' : 'recent', basis, date: claim[basis], ageMonths, thresholdMonths }
}

function legalStatusSummary(claims) {
  const counts = new Map()
  for (const claim of claims) {
    const status = legalStatuses.includes(claim.legalStatus) ? claim.legalStatus : 'Unable to Verify'
    counts.set(status, (counts.get(status) || 0) + 1)
  }
  return legalStatuses.filter((status) => counts.has(status)).map((status) => ({ status, count: counts.get(status) }))
}

// ---------- Research (reuse + isolation) ----------
// Reuse a successful report for the same person/province while it is still in the temporary store,
// and share an in-flight research promise between concurrent identical requests. This avoids paying
// twice for Tavily/Gemini when the same politician is compared again within the report TTL.
const recentResearch = new Map()
const inFlightResearch = new Map()

function researchKey({ candidateName, region }) {
  return `${normalizeCandidateName(candidateName)}\u0000${region || ''}`
}

function rememberResearch(key, researchId) {
  recentResearch.delete(key)
  recentResearch.set(key, researchId)
  const max = Number.isInteger(config.maxStoredReports) && config.maxStoredReports > 0 ? config.maxStoredReports : 500
  while (recentResearch.size > max) recentResearch.delete(recentResearch.keys().next().value)
}

export function clearComparisonResearchCache() {
  recentResearch.clear()
  inFlightResearch.clear()
}

async function researchOnce(search, research) {
  const key = researchKey(search)
  const recentId = recentResearch.get(key)
  if (recentId) {
    const stored = getResearchReport(recentId)
    if (stored?.extractionStatus === 'succeeded') return { report: { researchId: recentId, ...stored }, reused: true }
    recentResearch.delete(key)
  }
  if (inFlightResearch.has(key)) return { report: await inFlightResearch.get(key), reused: true }
  const pending = Promise.resolve().then(() => research(search))
  inFlightResearch.set(key, pending)
  try {
    const report = await pending
    if (report?.extractionStatus === 'succeeded' && report.researchId) rememberResearch(key, report.researchId)
    return { report, reused: false }
  } finally {
    inFlightResearch.delete(key)
  }
}

const researchErrorMessages = {
  TAVILY_SEARCH_FAILED: 'Web search failed for this politician. Please try again later.',
  TAVILY_NO_USABLE_SOURCES: 'No usable public sources were found for this politician.',
  RESEARCH_PROVIDER_NOT_CONFIGURED: 'The research service is not fully configured.',
  UNSUPPORTED_WEB_SEARCH_PROVIDER: 'The research service is not fully configured.',
  RESEARCH_MISMATCH: 'Research results did not match the requested politician and were discarded.',
}

function safeResearchError(error) {
  const code = Object.hasOwn(researchErrorMessages, error?.code) ? error.code : 'RESEARCH_FAILED'
  return { code, message: researchErrorMessages[code] || 'Research could not be completed for this politician. Please try again later.' }
}

function annotateReport(report, side, referenceTime) {
  const copy = structuredClone(report)
  for (const key of categoryKeys) {
    if (!Array.isArray(copy[key])) continue
    copy[key] = copy[key].map((claim, index) => ({
      ...claim,
      claimId: `${side.toUpperCase()}.${key}.${index + 1}`,
      freshness: claimFreshness(claim, key, referenceTime),
    }))
  }
  return copy
}

function buildSide(side, requested, outcome, referenceTime) {
  const base = { side, label: sideLabels[side], candidateName: requested.candidateName, region: requested.region || null }
  if (outcome.status === 'rejected') {
    const error = safeResearchError(outcome.reason)
    return { ...base, researchStatus: error.code === 'TAVILY_NO_USABLE_SOURCES' ? 'no_sources' : 'failed', error, researchId: null, generatedAt: null, reusedRecentResearch: false, report: null }
  }
  const { report, reused } = outcome.value
  // Guard against a result being attached to the wrong side: the report must describe exactly the requested search.
  if (!report || normalizeCandidateName(report.candidateName || '') !== normalizeCandidateName(requested.candidateName) || (report.region || null) !== base.region) {
    return { ...base, researchStatus: 'failed', error: safeResearchError({ code: 'RESEARCH_MISMATCH' }), researchId: null, generatedAt: null, reusedRecentResearch: false, report: null }
  }
  const researchStatus = report.status === 'no_sources_found' || report.sourceCount === 0 ? 'no_sources'
    : report.extractionStatus === 'failed' ? 'extraction_failed' : 'completed'
  return {
    ...base,
    researchStatus,
    error: researchStatus === 'extraction_failed' ? { code: report.providerError?.code || 'GEMINI_EXTRACTION_FAILED', message: report.providerError?.message || 'AI extraction did not complete for this politician.' } : null,
    researchId: report.researchId || null,
    generatedAt: report.generatedAt || null,
    reusedRecentResearch: Boolean(reused),
    report: annotateReport(report, side, referenceTime),
  }
}

function claimsFor(side, key) {
  return Array.isArray(side.report?.[key]) ? side.report[key] : []
}

function coverageFor(side, key) {
  if (side.researchStatus === 'failed' || side.researchStatus === 'extraction_failed') return 'unavailable'
  return claimsFor(side, key).length ? 'found' : 'not_found'
}

// ---------- AI comparison analysis ----------
const statementTypes = ['similarity', 'difference']
const MAX_CLAIMS_PER_CATEGORY = 15
const MAX_CLAIM_TEXT = 500
const MAX_STATEMENTS_PER_TYPE = 3

const analysisSchema = {
  type: 'object',
  properties: {
    statements: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          category: { type: 'string', enum: categoryKeys },
          type: { type: 'string', enum: statementTypes },
          text: { type: 'string' },
          claimIds: { type: 'array', items: { type: 'string' } },
        },
        required: ['category', 'type', 'text', 'claimIds'],
        additionalProperties: false,
      },
    },
  },
  required: ['statements'],
  additionalProperties: false,
}

function compactClaim(claim, key) {
  return {
    claimId: claim.claimId,
    category: key,
    text: claim.text.slice(0, MAX_CLAIM_TEXT),
    ...(claim.kind ? { kind: claim.kind } : {}),
    ...(key === 'legalHistory' ? { legalStatus: claim.legalStatus || 'Unable to Verify', ...(claim.statusAsOf ? { statusAsOf: claim.statusAsOf } : {}) } : {}),
    ...(claim.issue ? { issue: claim.issue } : {}),
    sourceDate: claim.publicationDate || null,
  }
}

function createAnalysisPrompt(a, b, sharedCategories) {
  const claims = sharedCategories.flatMap((key) => [
    ...claimsFor(a, key).slice(0, MAX_CLAIMS_PER_CATEGORY).map((claim) => compactClaim(claim, key)),
    ...claimsFor(b, key).slice(0, MAX_CLAIMS_PER_CATEGORY).map((claim) => compactClaim(claim, key)),
  ])
  return `You support a politically neutral civic research tool for Pakistan. Compare two politicians using ONLY the supplied source-linked claims. Politician A is "${a.candidateName}" (claimIds start with "A."). Politician B is "${b.candidateName}" (claimIds start with "B.").
Rules:
- Write short, factual statements of type "similarity" or "difference" within one category. Each statement must cite claimIds that support it, including at least one claim from A and at least one from B, all from that same category.
- Do not use prior knowledge, infer facts, or add details that are not in the cited claims.
- Describe; never evaluate. Do not say who is better, worse, more qualified, more capable, more honest, or more deserving. No winners, rankings, scores, ratings or voting recommendations.
- Legal: repeat the source-reported legalStatus of each cited claim. An allegation, investigation or charge is not a conviction. Never call anyone guilty, innocent or corrupt.
- Assets: restate only disclosed values with their dates. Do not total, convert, or call anyone wealthier or poorer.
- Promises are stated intentions, not achievements.
- If claims come from different dates, mention that they may not be directly comparable.
- If evidence in a category is too thin for a meaningful comparison, return no statement for it. Return at most ${MAX_STATEMENTS_PER_TYPE} similarities and ${MAX_STATEMENTS_PER_TYPE} differences per category.
Claims: ${JSON.stringify(claims)}`
}

export async function analyzeWithGemini(prompt, { fetchImpl = fetch, provider = config.aiExtraction, timeoutMs = config.requestTimeoutMs, claimCount = 0 } = {}) {
  assertGeminiConfigured(provider)
  const result = await requestGeminiJson(prompt, analysisSchema, { fetchImpl, provider, timeoutMs, logContext: { claimCount }, label: 'comparison analysis' })
  if (!result || !Array.isArray(result.statements)) throw new HttpError(502, 'GEMINI_MALFORMED_RESPONSE', 'Gemini comparison analysis did not match the expected structure.')
  return result
}

// Evaluative or verdict language is never allowed in comparison statements, even if the model produces it.
const evaluativePattern = /\b(better|worse|best|worst|superior|inferior|winner|loser|more (?:qualified|capable|competent|honest|deserving|experienced|effective|suitable)|less (?:qualified|capable|competent|honest|deserving|experienced|effective|suitable)|recommend\w*|should vote|vote for|ranks?|ranking|ranked|scores?|scored|rating|rated|guilty|innocent|corrupt|wealthier|richer|poorer)\b/i

// Only cited claims with one of these statuses can support the word "convicted"/"conviction".
const convictionStatuses = new Set(['Convicted', 'Appealed', 'Overturned'])

export function normalizeAnalysisStatements(raw, a, b) {
  const claimIndex = new Map()
  for (const side of [a, b]) {
    for (const key of categoryKeys) for (const claim of claimsFor(side, key)) claimIndex.set(claim.claimId, { side: side.side, key, claim })
  }
  const accepted = []
  let dropped = 0
  const perBucket = new Map()
  for (const statement of Array.isArray(raw?.statements) ? raw.statements : []) {
    const text = typeof statement?.text === 'string' ? statement.text.replace(/\s+/g, ' ').trim().slice(0, 600) : ''
    const category = categoryKeys.includes(statement?.category) ? statement.category : null
    const type = statementTypes.includes(statement?.type) ? statement.type : null
    const ids = [...new Set(Array.isArray(statement?.claimIds) ? statement.claimIds.filter((id) => typeof id === 'string') : [])]
    const cited = ids.map((id) => claimIndex.get(id))
    const valid = text && category && type && cited.length
      && cited.every((entry) => entry && entry.key === category)
      && cited.some((entry) => entry.side === 'a') && cited.some((entry) => entry.side === 'b')
      && !evaluativePattern.test(text)
      && !(category === 'legalHistory' && /\bconvict/i.test(text) && !cited.some((entry) => convictionStatuses.has(entry.claim.legalStatus)))
    const bucket = `${category}:${type}`
    if (!valid || (perBucket.get(bucket) || 0) >= MAX_STATEMENTS_PER_TYPE) { dropped += 1; continue }
    perBucket.set(bucket, (perBucket.get(bucket) || 0) + 1)
    accepted.push({
      category,
      categoryLabel: categoryLabels[category],
      type,
      text,
      citations: cited.map(({ side, claim }) => ({
        side,
        claimId: claim.claimId,
        sourceId: claim.sourceId,
        sourceUrl: claim.sourceUrl,
        sourceTitle: claim.sourceTitle,
        publisher: claim.publisher,
        publicationDate: claim.publicationDate ?? null,
        ...(category === 'legalHistory' ? { legalStatus: claim.legalStatus || 'Unable to Verify' } : {}),
      })),
    })
  }
  return { statements: accepted, droppedStatementCount: dropped }
}

const analysisErrorMessages = {
  GEMINI_RATE_LIMITED: 'Comparison analysis is unavailable because Gemini is rate limited.',
  GEMINI_UNAVAILABLE: 'Comparison analysis is unavailable because Gemini is temporarily unavailable.',
  GEMINI_TIMEOUT: 'Comparison analysis timed out.',
  GEMINI_MALFORMED_RESPONSE: 'Comparison analysis returned an invalid response and was discarded.',
  RESEARCH_PROVIDER_NOT_CONFIGURED: 'Comparison analysis is not configured.',
  UNSUPPORTED_AI_EXTRACTION_PROVIDER: 'Comparison analysis is not configured.',
}

async function runAnalysis(a, b, analyze) {
  const base = { generatedAt: null, statements: [], droppedStatementCount: 0 }
  if (a.researchStatus !== 'completed' || b.researchStatus !== 'completed') {
    return { ...base, status: 'skipped', message: 'Comparison analysis was not generated because research did not complete for both politicians. Only the available findings are shown; they are not a complete comparison.' }
  }
  const sharedCategories = categoryKeys.filter((key) => claimsFor(a, key).length && claimsFor(b, key).length)
  if (!sharedCategories.length) {
    return { ...base, status: 'skipped', message: 'Insufficient evidence: no category has source-linked findings for both politicians, so no comparison statements were generated.' }
  }
  const claimCount = sharedCategories.reduce((total, key) => total + claimsFor(a, key).length + claimsFor(b, key).length, 0)
  try {
    const raw = await analyze(createAnalysisPrompt(a, b, sharedCategories), { claimCount })
    const { statements, droppedStatementCount } = normalizeAnalysisStatements(raw, a, b)
    return {
      status: 'completed',
      message: statements.length ? null : 'Insufficient evidence: no source-supported similarities or differences were identified.',
      generatedAt: new Date().toISOString(),
      statements,
      droppedStatementCount,
    }
  } catch (error) {
    const message = analysisErrorMessages[error?.code] || 'Comparison analysis could not be completed.'
    return { ...base, status: 'failed', message: `${message} The side-by-side findings below are unaffected.` }
  }
}

function evidenceNote(key, label, a, b, coverage, statementCount, analysis) {
  const sides = [[a, coverage.a], [b, coverage.b]]
  const unavailable = sides.filter(([, value]) => value === 'unavailable').map(([side]) => side.candidateName)
  if (unavailable.length) return `Not compared: research did not complete for ${unavailable.join(' and ')}.`
  const missing = sides.filter(([, value]) => value === 'not_found').map(([side]) => side.candidateName)
  if (missing.length) {
    const caveat = key === 'legalHistory' ? ' Absence of a legal record in retrieved sources does not mean no cases exist.'
      : key === 'assets' ? ' A missing asset declaration is not evidence of zero assets.' : ''
    return `Information not found for ${missing.join(' and ')} in retrieved sources, so ${label.toLowerCase()} is not compared.${caveat}`
  }
  if (analysis.status !== 'completed') return analysis.message
  if (!statementCount) return 'Findings exist for both politicians, but no source-supported similarity or difference was identified. Review both columns directly.'
  return null
}

export async function createCandidateComparison({ candidateA, candidateB }, adapters = {}) {
  const research = adapters.createCandidateResearch || createCandidateResearch
  const analyze = adapters.analyzeComparison || analyzeWithGemini
  const referenceTime = adapters.now ? adapters.now() : Date.now()

  // Research each politician independently and concurrently; results are bound to their side by position.
  const [outcomeA, outcomeB] = await Promise.allSettled([researchOnce(candidateA, research), researchOnce(candidateB, research)])
  const a = buildSide('a', candidateA, outcomeA, referenceTime)
  const b = buildSide('b', candidateB, outcomeB, referenceTime)

  if (a.researchStatus === 'failed' && b.researchStatus === 'failed') {
    throw new HttpError(502, 'COMPARISON_RESEARCH_FAILED', 'Research failed for both politicians, so no comparison could be produced. Please try again later.', {
      candidates: { a: { candidateName: a.candidateName, error: a.error }, b: { candidateName: b.candidateName, error: b.error } },
    })
  }

  const analysis = await runAnalysis(a, b, analyze)
  const categories = comparisonCategories.map(([key, label]) => {
    const coverage = { a: coverageFor(a, key), b: coverageFor(b, key) }
    const statements = analysis.statements.filter((statement) => statement.category === key)
    const countOutdated = (side) => claimsFor(side, key).filter((claim) => claim.freshness?.status !== 'recent').length
    return {
      key,
      label,
      coverage,
      claimCounts: { a: claimsFor(a, key).length, b: claimsFor(b, key).length },
      possiblyOutdatedOrUndatedCounts: { a: countOutdated(a), b: countOutdated(b) },
      ...(key === 'legalHistory' ? { legalStatusSummary: { a: legalStatusSummary(claimsFor(a, key)), b: legalStatusSummary(claimsFor(b, key)) } } : {}),
      similarities: statements.filter((statement) => statement.type === 'similarity'),
      differences: statements.filter((statement) => statement.type === 'difference'),
      evidenceNote: evidenceNote(key, label, a, b, coverage, statements.length, analysis),
    }
  })

  const incompleteReasons = [a, b].filter((side) => side.researchStatus !== 'completed').map((side) => (
    side.researchStatus === 'no_sources' ? `No usable public sources were found for ${side.candidateName}.`
      : side.researchStatus === 'extraction_failed' ? `Sources were retrieved for ${side.candidateName}, but AI extraction did not complete, so no findings are available.`
        : `Research failed for ${side.candidateName}: ${side.error.message}`
  ))

  return {
    comparisonStatus: incompleteReasons.length ? 'incomplete' : 'complete',
    incompleteReasons,
    generatedAt: new Date().toISOString(),
    staleAfterMonths,
    candidates: { a, b },
    categories,
    analysis,
    limitations: [
      'Each politician was researched independently; findings for one are never used for the other.',
      'Similarities and differences are AI-generated from extracted claims and must cite findings for both politicians; they are not independently verified.',
      'Absence from retrieved sources is not evidence that a fact, legal case or asset does not exist.',
      'Legal statuses reflect what one source reported at its date. Allegations are not proven facts.',
      `Claims older than ${staleAfterMonths.default} months (${staleAfterMonths.legalHistory} months for legal history and assets), or without a date, are flagged as possibly outdated. For undated legal and asset claims, the latest year mentioned in the claim is used.`,
      'VoteLens AI does not rank politicians, declare a winner or recommend how to vote.',
    ],
  }
}
