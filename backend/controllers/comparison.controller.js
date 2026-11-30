import { createCandidateComparison } from '../services/candidateComparison.service.js'
import { assertResearchProvidersConfigured } from '../services/providerStatus.service.js'
import { HttpError } from '../utils/httpError.js'

export function createComparisonController({ compare = createCandidateComparison, providerCheck = assertResearchProvidersConfigured } = {}) {
  return async function compareCandidates(request, response) {
    const { status, missing } = providerCheck(['webSearch'])
    if (missing.length) {
      throw new HttpError(503, 'RESEARCH_PROVIDER_NOT_CONFIGURED', 'Politician comparison requires a configured Tavily web search provider.', { missingProviders: missing, providers: status })
    }
    response.status(200).json(await compare(request.comparison))
  }
}
