import { HttpError } from './httpError.js'

export function validateCandidateSearch(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpError(400, 'INVALID_REQUEST', 'Request body must be a JSON object.')
  }
  const candidateName = typeof body.candidateName === 'string' ? body.candidateName.trim() : ''
  if (candidateName.length < 2 || candidateName.length > 120) {
    throw new HttpError(400, 'INVALID_CANDIDATE_NAME', 'candidateName must contain 2 to 120 characters.')
  }
  const region = body.region == null || body.region === '' ? null : String(body.region).trim()
  if (region && region.length > 100) {
    throw new HttpError(400, 'INVALID_REGION', 'region must be 100 characters or fewer.')
  }
  return { candidateName, region }
}
