import { validateSourceUrl } from '../utils/sourceUrl.js'
import { HttpError } from '../utils/httpError.js'

const evidenceTypes = new Set(['official_record', 'court_record', 'candidate_statement', 'news_report', 'ai_generated_summary'])

export function createEvidenceClaim(input) {
  const sourceUrl = validateSourceUrl(input?.sourceUrl)
  if (!sourceUrl) throw new HttpError(400, 'INVALID_SOURCE_URL', 'Evidence requires a valid public HTTPS source URL.')
  if (typeof input.claimText !== 'string' || !input.claimText.trim()) {
    throw new HttpError(400, 'INVALID_EVIDENCE_CLAIM', 'Evidence requires claimText.')
  }
  if (typeof input.sourceTitle !== 'string' || !input.sourceTitle.trim()) {
    throw new HttpError(400, 'INVALID_SOURCE_TITLE', 'Evidence requires sourceTitle.')
  }
  if (!evidenceTypes.has(input.evidenceType)) {
    throw new HttpError(400, 'INVALID_EVIDENCE_TYPE', 'Unsupported evidenceType.')
  }
  return {
    claimText: input.claimText.trim(),
    sourceUrl,
    sourceTitle: input.sourceTitle.trim(),
    publicationDate: input.publicationDate || null,
    retrievedAt: new Date().toISOString(),
    evidenceType: input.evidenceType,
    verificationStatus: input.verificationStatus || 'unverified',
  }
}

// Keep separate source claims as separate evidence; do not silently pick a winner or merge them.
export function preserveSourceClaims(claims) {
  if (!Array.isArray(claims)) throw new HttpError(400, 'INVALID_EVIDENCE_SET', 'Evidence must be provided as an array of source-backed claims.')
  return claims.map(createEvidenceClaim)
}
