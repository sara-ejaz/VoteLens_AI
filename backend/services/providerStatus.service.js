import { config } from '../config/env.js'

const ready = ({ provider, apiUrl, apiKey }) => Boolean(provider && apiUrl && apiKey)

export function getProviderStatus() {
  return {
    webSearch: { configured: config.webSearch.provider?.toLowerCase() === 'tavily' && ready(config.webSearch), provider: config.webSearch.provider || null },
    imageSearch: { configured: ready(config.imageSearch), provider: config.imageSearch.provider || null },
    structuredExtraction: {
      configured: config.aiExtraction.provider?.toLowerCase() === 'gemini' && ready(config.aiExtraction) && Boolean(config.aiExtraction.model),
      provider: config.aiExtraction.provider || null,
      model: config.aiExtraction.model || null,
    },
  }
}

export function assertResearchProvidersConfigured(requiredProviders = ['webSearch', 'structuredExtraction']) {
  const status = getProviderStatus()
  const missing = requiredProviders.filter((key) => !status[key]?.configured)
  return { status, missing }
}
