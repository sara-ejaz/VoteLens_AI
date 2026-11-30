import { config } from '../config/env.js'
import { officialSources, secondarySources } from '../config/sourceRegistry.js'
import { HttpError } from '../utils/httpError.js'
import { validateSourceUrl } from '../utils/sourceUrl.js'
import { assertResearchProvidersConfigured } from './providerStatus.service.js'

function safeProviderError(provider, status, code) {
  if (status === 429) return new HttpError(503, `${provider.toUpperCase()}_RATE_LIMITED`, `${provider} rate limit reached. Please try again later.`)
  if (status === 401 || status === 403) return new HttpError(502, `${provider.toUpperCase()}_AUTH_FAILED`, `${provider} rejected the configured credentials.`)
  return new HttpError(502, `${provider.toUpperCase()}_REQUEST_FAILED`, `${provider} search failed (${code || `HTTP_${status}`}).`)
}

function sourcePublisher(url) {
  return new URL(url).hostname.replace(/^www\./, '')
}

function queryError(error) {
  const code = ['TAVILY_TIMEOUT', 'TAVILY_RATE_LIMITED', 'TAVILY_AUTH_FAILED', 'TAVILY_REQUEST_FAILED', 'TAVILY_UNAVAILABLE', 'TAVILY_INVALID_RESPONSE'].includes(error?.code)
    ? error.code
    : 'TAVILY_UNAVAILABLE'
  const messages = {
    TAVILY_TIMEOUT: 'Tavily search timed out.',
    TAVILY_RATE_LIMITED: 'Tavily rate limit reached.',
    TAVILY_AUTH_FAILED: 'Tavily rejected the configured credentials.',
    TAVILY_REQUEST_FAILED: 'Tavily search request failed.',
    TAVILY_INVALID_RESPONSE: 'Tavily returned an invalid search response.',
    TAVILY_UNAVAILABLE: 'Tavily search is temporarily unavailable.',
  }
  return { code, message: messages[code] }
}

function usableResultCount(results) {
  return results.filter((result) => validateSourceUrl(result?.url)
    && (typeof result.raw_content === 'string' && result.raw_content.trim() || typeof result.content === 'string' && result.content.trim())).length
}

export async function searchPublicSources(candidateName, region, { fetchImpl = fetch, provider = config.webSearch, timeoutMs = config.requestTimeoutMs, sourceRegistry = [...officialSources, ...secondarySources] } = {}) {
  const { status, missing } = assertResearchProvidersConfigured(['webSearch'])
  if (!provider.provider || !provider.apiUrl || !provider.apiKey) {
    throw new HttpError(503, 'RESEARCH_PROVIDER_NOT_CONFIGURED', 'Tavily web search is not configured.', { missingProviders: missing, providers: status })
  }
  if (provider.provider.toLowerCase() !== 'tavily') throw new HttpError(503, 'UNSUPPORTED_WEB_SEARCH_PROVIDER', 'WEB_SEARCH_PROVIDER must be set to tavily.')

  const location = region ? ` ${region}, Pakistan` : ' Pakistan'
  const officialDomains = sourceRegistry.filter((source) => source.type === 'official').map((source) => new URL(source.url).hostname.replace(/^www\./, ''))
  const queries = [
    { queryId: 'candidate_overview', query: `${candidateName}${location} politician political history education achievements legal cases assets manifesto public statements`, domains: undefined },
    { queryId: 'official_records', query: `${candidateName}${location} politician official record election parliament assembly`, domains: officialDomains.length ? officialDomains : undefined },
  ]
  const retrievedAt = new Date().toISOString()
  const completed = await Promise.all(queries.map(async ({ queryId, query, domains }) => {
    const startedAt = Date.now()
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    let httpStatus = null
    try {
      const response = await fetchImpl(provider.apiUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ api_key: provider.apiKey, query, topic: 'general', search_depth: 'advanced', max_results: 8, include_raw_content: true, ...(domains ? { include_domains: domains } : {}) }),
        signal: controller.signal,
      })
      httpStatus = response.status
      if (!response.ok) {
        let code
        try {
          const body = await response.json()
          code = body?.detail?.error || body?.error?.code
        } catch {}
        console.warn('Tavily returned an error response', { status: response.status })
        throw safeProviderError('tavily', response.status, code)
      }
      const payload = await response.json()
      if (!payload || !Array.isArray(payload.results)) throw new HttpError(502, 'TAVILY_INVALID_RESPONSE', 'Tavily returned an invalid search response.')
      return {
        payload,
        diagnostic: {
          queryId, status: 'succeeded', httpStatus, durationMs: Date.now() - startedAt,
          resultCount: payload.results.length, usableSourceCount: usableResultCount(payload.results), error: null,
        },
      }
    } catch (error) {
      let safeError
      if (error.name === 'AbortError') safeError = new HttpError(504, 'TAVILY_TIMEOUT', 'Tavily search timed out. Please try again.')
      else if (error instanceof HttpError) safeError = error
      else {
        const networkCode = error.cause?.code
        console.error('Tavily request failed', {
          reason: error.name || 'network_error',
          networkCode: typeof networkCode === 'string' && /^[A-Z0-9_]{1,32}$/.test(networkCode) ? networkCode : undefined,
        })
        safeError = new HttpError(502, 'TAVILY_UNAVAILABLE', 'Tavily search is temporarily unavailable.')
      }
      return {
        payload: null,
        diagnostic: {
          queryId, status: 'failed', httpStatus, durationMs: Date.now() - startedAt,
          resultCount: 0, usableSourceCount: 0, error: queryError(safeError),
        },
      }
    } finally { clearTimeout(timer) }
  }))

  const sourceByUrl = new Map()
  for (const result of completed.flatMap((item) => Array.isArray(item.payload?.results) ? item.payload.results : [])) {
    const sourceUrl = validateSourceUrl(result.url)
    const content = typeof result.raw_content === 'string' && result.raw_content.trim() ? result.raw_content : result.content || ''
    if (!sourceUrl || !content.trim() || sourceByUrl.has(sourceUrl)) continue
    const publisher = sourcePublisher(sourceUrl)
    const configuredSource = sourceRegistry.find((source) => new URL(source.url).hostname.replace(/^www\./, '') === publisher)
    sourceByUrl.set(sourceUrl, {
      sourceId: `source-${sourceByUrl.size + 1}`,
      title: typeof result.title === 'string' && result.title.trim() ? result.title.trim() : publisher,
      url: sourceUrl,
      publisher: configuredSource?.name || publisher,
      publicationDate: typeof result.published_date === 'string' ? result.published_date : null,
      retrievedAt,
      content: content.slice(0, 12000),
      sourceType: configuredSource?.type || 'unclassified',
      relevance: Number.isFinite(result.score) ? result.score : null,
    })
  }
  const priority = (source) => source.sourceType === 'official' ? 0 : source.sourceType === 'secondary' ? 1 : 2
  const sources = [...sourceByUrl.values()].sort((a, b) => priority(a) - priority(b) || (b.relevance ?? 0) - (a.relevance ?? 0)).slice(0, 12)
  const successfulQueryCount = completed.filter((item) => item.diagnostic.status === 'succeeded').length
  const failedQueryCount = completed.length - successfulQueryCount
  const diagnostics = {
    status: successfulQueryCount === 0 ? 'failed' : failedQueryCount ? 'partial' : 'succeeded',
    queryCount: completed.length,
    successfulQueryCount,
    failedQueryCount,
    resultCount: completed.reduce((count, item) => count + item.diagnostic.resultCount, 0),
    usableSourceCount: sources.length,
    queries: completed.map((item) => item.diagnostic),
  }

  if (!sources.length) {
    const allFailed = successfulQueryCount === 0
    throw new HttpError(502, allFailed ? 'TAVILY_SEARCH_FAILED' : 'TAVILY_NO_USABLE_SOURCES', allFailed ? 'All Tavily searches failed.' : 'Tavily returned no usable source records.', { searchDiagnostics: diagnostics })
  }
  return { sources, diagnostics }
}
