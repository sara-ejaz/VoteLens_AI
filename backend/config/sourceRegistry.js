import { config } from './env.js'
import { validateSourceUrl } from '../utils/sourceUrl.js'

export const officialSources = Object.freeze([
  { id: 'ecp', name: 'Election Commission of Pakistan', url: 'https://ecp.gov.pk/', type: 'official' },
  { id: 'national-assembly', name: 'National Assembly of Pakistan', url: 'https://na.gov.pk/', type: 'official' },
  { id: 'supreme-court', name: 'Supreme Court of Pakistan', url: 'https://sja.scp.gov.pk/', type: 'official' },
  { id: 'punjab-assembly', name: 'Punjab Assembly', url: 'https://www.pap.gov.pk/', type: 'official' },
  { id: 'sindh-assembly', name: 'Sindh Assembly', url: 'https://www.pas.gov.pk/', type: 'official' },
  { id: 'khyber-pakhtunkhwa-assembly', name: 'Khyber Pakhtunkhwa Assembly', url: 'https://www.pakp.gov.pk/', type: 'official' },
  { id: 'balochistan-assembly', name: 'Balochistan Assembly', url: 'https://pabalochistan.gov.pk/', type: 'official' },
])

function loadSecondarySources(value) {
  let entries
  try {
    entries = JSON.parse(value)
  } catch {
    throw new Error('SECONDARY_SOURCES_JSON must be a JSON array.')
  }
  if (!Array.isArray(entries)) throw new Error('SECONDARY_SOURCES_JSON must be a JSON array.')
  return Object.freeze(entries.map((source) => {
    const url = validateSourceUrl(source?.url)
    if (!source?.id || !source?.name || !url) {
      throw new Error('Each secondary source requires an id, name, and public HTTPS URL.')
    }
    return { id: String(source.id), name: String(source.name), url, type: 'secondary' }
  }))
}

// Add only publishers selected by editorial policy; none are assumed by default.
export const secondarySources = loadSecondarySources(config.secondarySourcesJson)

export function getSourceRegistryStatus() {
  return {
    sources: [...officialSources, ...secondarySources].map((source) => ({ ...source, status: 'not_checked' })),
    note: 'Registry URLs are configured, but source availability, robots.txt, terms, and APIs have not been checked or fetched.',
  }
}
