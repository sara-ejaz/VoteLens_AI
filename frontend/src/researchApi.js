// Set VITE_API_BASE_URL at build time (e.g. https://xxxx.awsapprunner.com). It is public, never a secret.
// The localhost fallback applies only to the local dev server.
const configuredBaseUrl = import.meta.env.VITE_API_BASE_URL || (import.meta.env.DEV ? 'http://localhost:3002' : '')
const API_BASE_URL = configuredBaseUrl.replace(/\/$/, '')
const REQUEST_TIMEOUT_MS = 90000
// A comparison runs two research pipelines concurrently plus one analysis step.
const COMPARISON_TIMEOUT_MS = 120000

async function postJson(path, body, timeoutMs) {
  if (!API_BASE_URL) throw new Error('The research service URL is not configured for this deployment (VITE_API_BASE_URL).')
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  let response
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    })
  } catch (error) {
    throw new Error(error?.name === 'AbortError'
      ? 'The research request took too long. Please try again.'
      : 'Could not reach the research service. Check your connection and try again.')
  } finally {
    clearTimeout(timer)
  }

  let payload
  try {
    payload = await response.json()
  } catch {
    throw new Error('The research service returned an unreadable response.')
  }

  if (!response.ok) {
    const error = new Error(payload?.error || `Research request failed (HTTP ${response.status}).`)
    error.code = payload?.code
    error.details = payload?.details
    throw error
  }
  return payload
}

export function researchCandidate(candidateName, region = '') {
  return postJson('/api/research/candidates', { candidateName, region: region || null }, REQUEST_TIMEOUT_MS)
}

export function compareCandidates(candidateA, candidateB) {
  return postJson('/api/research/compare', {
    candidateA: { candidateName: candidateA.candidateName, region: candidateA.region || null },
    candidateB: { candidateName: candidateB.candidateName, region: candidateB.region || null },
  }, COMPARISON_TIMEOUT_MS)
}
