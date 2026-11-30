import { pakistanRegions } from '../config/regions.js'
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

// Normalizes a name for identity comparison only (never for display or searching).
export function normalizeCandidateName(name) {
  return String(name).normalize('NFKC').toLocaleLowerCase('en').replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim()
}

function validateComparisonSide(value, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new HttpError(400, 'MISSING_CANDIDATE', `Politician ${label} is required.`, { candidate: label.toLowerCase() })
  }
  const candidateName = typeof value.candidateName === 'string' ? value.candidateName.replace(/\s+/g, ' ').trim() : ''
  if (!candidateName) {
    throw new HttpError(400, 'MISSING_CANDIDATE', `Enter a name for Politician ${label}.`, { candidate: label.toLowerCase() })
  }
  if (candidateName.length < 2 || candidateName.length > 120) {
    throw new HttpError(400, 'INVALID_CANDIDATE_NAME', `Politician ${label}'s name must contain 2 to 120 characters.`, { candidate: label.toLowerCase() })
  }
  let region = null
  if (value.region != null && value.region !== '') {
    region = typeof value.region === 'string' ? value.region.trim() : ''
    if (!pakistanRegions.includes(region)) {
      throw new HttpError(400, 'INVALID_REGION', `Politician ${label}'s province must be one of: ${pakistanRegions.join(', ')}.`, { candidate: label.toLowerCase() })
    }
  }
  return { candidateName, region }
}

export function validateComparisonRequest(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpError(400, 'INVALID_REQUEST', 'Request body must be a JSON object.')
  }
  const candidateA = validateComparisonSide(body.candidateA, 'A')
  const candidateB = validateComparisonSide(body.candidateB, 'B')
  // Same normalized name is treated as the same person unless both provinces are given and differ
  // (namesakes in different provinces are common in Pakistan).
  const sameName = normalizeCandidateName(candidateA.candidateName) === normalizeCandidateName(candidateB.candidateName)
  const distinctProvinces = candidateA.region && candidateB.region && candidateA.region !== candidateB.region
  if (sameName && !distinctProvinces) {
    throw new HttpError(400, 'SAME_CANDIDATE', 'Politician A and Politician B appear to be the same person. Enter two different politicians, or choose different provinces for namesakes.')
  }
  return { candidateA, candidateB }
}
