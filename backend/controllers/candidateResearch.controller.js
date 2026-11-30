import { getResearchReport } from '../services/researchStore.service.js'
import { createCandidateResearch } from '../services/candidateResearch.service.js'
import { assertResearchProvidersConfigured } from '../services/providerStatus.service.js'
import { validateCandidateSearch } from '../utils/requestValidation.js'
import { HttpError } from '../utils/httpError.js'

export async function researchCandidate(request, response) {
  const search = validateCandidateSearch(request.body)
  const { status, missing } = assertResearchProvidersConfigured(['webSearch'])
  if (missing.length) {
    throw new HttpError(503, 'RESEARCH_PROVIDER_NOT_CONFIGURED', 'Candidate research requires a configured Tavily web search provider.', { missingProviders: missing, providers: status })
  }
  const result = await createCandidateResearch(search)
  response.status(200).json(result)
}

export function getCandidateResearch(request, response) {
  const report = getResearchReport(request.params.researchId)
  if (!report) throw new HttpError(404, 'RESEARCH_NOT_FOUND', 'Research report was not found or has expired from temporary memory.')
  response.json(report)
}
