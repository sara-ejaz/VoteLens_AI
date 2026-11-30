import { assertResearchProvidersConfigured } from './providerStatus.service.js'
import { HttpError } from '../utils/httpError.js'

// Search public profile images by a user-confirmed name only. Uploaded faces are never matched.
export async function searchPublicCandidateImages(_candidateName) {
  const { status, missing } = assertResearchProvidersConfigured(['imageSearch'])
  if (missing.length) {
    throw new HttpError(503, 'IMAGE_SEARCH_NOT_CONFIGURED', 'Public image search is unavailable. An image search provider must be configured; uploaded photos are not used to identify people.')
  }
  throw new HttpError(503, 'PROVIDER_ADAPTER_UNAVAILABLE', 'Image search credentials are present, but no provider adapter has been implemented or selected.')
}
