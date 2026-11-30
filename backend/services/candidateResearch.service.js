import { config } from '../config/env.js'
import { storeResearchReport } from './researchStore.service.js'
import { searchPublicSources } from './webSearch.service.js'
import { extractStructuredEvidence } from './structuredExtraction.service.js'

const categories = ['candidateIdentity', 'education', 'politicalHistory', 'achievements', 'legalHistory', 'assets', 'manifestoAndPromises', 'politicalIssueFocus']

const extractionErrorMessages = {
  GEMINI_UNAVAILABLE: 'Gemini is temporarily unavailable. Sources were retrieved, but no claims were generated.',
  GEMINI_RATE_LIMITED: 'Gemini is rate limited. Sources were retrieved, but no claims were generated.',
  GEMINI_TIMEOUT: 'Gemini timed out. Sources were retrieved, but no claims were generated.',
  GEMINI_AUTH_FAILED: 'Gemini rejected the configured credentials. Sources were retrieved, but no claims were generated.',
  GEMINI_REQUEST_FAILED: 'Gemini extraction failed. Sources were retrieved, but no claims were generated.',
  GEMINI_MALFORMED_RESPONSE: 'Gemini returned an invalid response. Sources were retrieved, but no claims were generated.',
  RESEARCH_PROVIDER_NOT_CONFIGURED: 'Gemini extraction is not configured. Sources were retrieved, but no claims were generated.',
  UNSUPPORTED_AI_EXTRACTION_PROVIDER: 'The configured extraction provider is unsupported. Sources were retrieved, but no claims were generated.',
}

function emptyClaims() {
  return Object.fromEntries(categories.map((key) => [key, []]))
}

function extractionFailure(error) {
  const code = Object.hasOwn(extractionErrorMessages, error?.code) ? error.code : 'GEMINI_EXTRACTION_FAILED'
  return {
    code,
    message: extractionErrorMessages[code] || 'AI extraction failed. Sources were retrieved, but no claims were generated.',
  }
}

export async function createCandidateResearch(search, adapters = {}) {
  const searchSources = adapters.searchPublicSources || searchPublicSources
  const extract = adapters.extractStructuredEvidence || extractStructuredEvidence
  const searchResult = await searchSources(search.candidateName, search.region)
  const sources = Array.isArray(searchResult) ? searchResult : searchResult.sources
  const searchDiagnostics = Array.isArray(searchResult) ? null : searchResult.diagnostics
  let findings = Object.fromEntries(categories.map((key) => [key, 'Not found in retrieved sources']))
  let extractionStatus = 'not_run'
  let providerError = null

  if (sources.length) {
    try {
      findings = await extract(sources, { candidateName: search.candidateName })
      extractionStatus = 'succeeded'
    } catch (error) {
      findings = emptyClaims()
      extractionStatus = 'failed'
      providerError = { provider: 'gemini', ...extractionFailure(error) }
    }
  }

  const publicSources = sources.map(({ content, relevance, ...source }) => source)
  const limitations = [
    'Search coverage is not exhaustive.',
    'Extracted statements are not independently verified; review original linked sources.',
    'Absence from retrieved sources is not evidence that a fact or record does not exist.',
  ]
  if (extractionStatus === 'failed') limitations.push('Retrieved search results are source references only; no candidate facts were extracted or verified.')
  const report = {
    candidateName: search.candidateName,
    region: search.region || null,
    status: !sources.length ? 'no_sources_found' : extractionStatus === 'failed' ? 'search_succeeded_extraction_failed' : 'completed_with_retrieved_sources',
    searchStatus: searchDiagnostics?.status || 'succeeded',
    ...(searchDiagnostics ? { searchDiagnostics } : {}),
    extractionStatus,
    providerError,
    generatedAt: new Date().toISOString(),
    sourceCount: sources.length,
    sources: publicSources,
    ...findings,
    limitations,
    expiresInSeconds: config.researchTtlSeconds,
  }
  const researchId = storeResearchReport(report)
  return { researchId, ...report }
}
