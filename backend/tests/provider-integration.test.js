import assert from 'node:assert/strict'
import test from 'node:test'
import { createCandidateResearch } from '../services/candidateResearch.service.js'
import { getResearchReport } from '../services/researchStore.service.js'
import { extractStructuredEvidence } from '../services/structuredExtraction.service.js'
import { searchPublicSources } from '../services/webSearch.service.js'

const tavilyProvider = { provider: 'tavily', apiUrl: 'https://api.tavily.test/search', apiKey: 'test-key' }
const geminiProvider = { provider: 'gemini', apiUrl: 'https://generativelanguage.googleapis.com/v1beta/models', apiKey: 'test-key', model: 'gemini-test-model' }
const source = {
  sourceId: 'source-1', title: 'Candidate record', url: 'https://example.gov.pk/candidate', publisher: 'example.gov.pk',
  publicationDate: '2025-01-01', retrievedAt: '2025-01-02T00:00:00.000Z', content: 'The source says the candidate served as a member.',
  sourceType: 'official', relevance: 0.9,
}
const emptyExtraction = Object.fromEntries(['candidateIdentity', 'education', 'politicalHistory', 'achievements', 'legalHistory', 'assets', 'manifestoAndPromises', 'politicalIssueFocus'].map((key) => [key, []]))

test('Tavily search returns multiple normalized records and targets official sources', async () => {
  const calls = []
  const fetchImpl = async (_url, options) => {
    const body = JSON.parse(options.body)
    calls.push(body)
    return new Response(JSON.stringify({ results: [{ title: 'Candidate', url: 'https://example.gov.pk/candidate', published_date: '2025-01-01', raw_content: 'Official content', score: 0.9 }] }), { status: 200 })
  }
  const result = await searchPublicSources('A Candidate', 'Punjab', { fetchImpl, provider: tavilyProvider, sourceRegistry: [{ name: 'Election office', type: 'official', url: 'https://example.gov.pk/' }] })
  assert.equal(calls.length, 2)
  assert.match(calls[0].query, /A Candidate.*Punjab, Pakistan/)
  assert.deepEqual(calls[1].include_domains, ['example.gov.pk'])
  assert.equal(result.sources.length, 1)
  assert.equal(result.sources[0].publisher, 'Election office')
  assert.equal(result.sources[0].content, 'Official content')
  assert.ok(result.sources[0].retrievedAt)
  assert.equal(result.diagnostics.status, 'succeeded')
  assert.equal(result.diagnostics.resultCount, 2)
  assert.deepEqual(result.diagnostics.queries.map(({ status }) => status), ['succeeded', 'succeeded'])
})

test('Gemini extraction attaches evidence only from a retrieved source ID', async () => {
  const extracted = { ...emptyExtraction, politicalHistory: [{ ...emptyExtraction.candidateIdentity, text: 'Served as a member.', sourceId: 'source-1' }, { text: 'Unsupported claim.', sourceId: 'invented-source' }] }
  let request
  const fetchImpl = async (url, options) => {
    request = { url, options }
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(extracted) }] } }] }), { status: 200 })
  }
  const report = await extractStructuredEvidence([source], { fetchImpl, provider: geminiProvider, candidateName: 'A Candidate' })
  assert.equal(request.url, `${geminiProvider.apiUrl}/${geminiProvider.model}:generateContent`)
  assert.equal(request.options.headers['x-goog-api-key'], 'test-key')
  assert.equal(report.politicalHistory.length, 1)
  assert.equal(report.politicalHistory[0].sourceUrl, source.url)
  assert.equal(report.politicalHistory[0].publisher, source.publisher)
  assert.equal(report.politicalHistory[0].retrievedAt, source.retrievedAt)
  assert.equal(report.education, 'Not found in retrieved sources')
})

test('Gemini sends all retrieved source references in one compact extraction request', async () => {
  const sources = [source, ...Array.from({ length: 4 }, (_, index) => ({
    ...source, sourceId: `source-${index + 2}`, title: `Source ${index + 2}`,
    url: `https://example.gov.pk/candidate-${index + 2}`,
  }))]
  const requestedIds = []
  const fetchImpl = async (_url, options) => {
    const body = JSON.parse(options.body)
    const prompt = body.contents[0].parts[0].text
    const ids = [...prompt.matchAll(/"sourceId":"([^"]+)"/g)].map((match) => match[1])
    requestedIds.push(...ids)
    const extracted = { ...emptyExtraction, politicalHistory: [{ text: `Statement from ${ids[0]}`, sourceId: ids[0], kind: 'public_statement' }] }
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(extracted) }] } }] }), { status: 200 })
  }

  const result = await extractStructuredEvidence(sources, { fetchImpl, provider: geminiProvider, candidateName: 'A Candidate' })
  assert.equal(requestedIds.length, sources.length)
  assert.deepEqual(new Set(requestedIds), new Set(sources.map(({ sourceId }) => sourceId)))
  assert.equal(result.politicalHistory.length, 1)
  assert.ok(result.politicalHistory.every((claim) => sources.some((item) => item.sourceId === claim.sourceId && item.url === claim.sourceUrl)))
})

test('empty search results do not call Gemini and return explicit empty states', async () => {
  let extractionCalled = false
  const result = await createCandidateResearch({ candidateName: 'A Candidate', region: null }, {
    searchPublicSources: async () => [],
    extractStructuredEvidence: async () => { extractionCalled = true; return emptyExtraction },
  })
  assert.equal(extractionCalled, false)
  assert.equal(result.status, 'no_sources_found')
  assert.equal(result.education, 'Not found in retrieved sources')
})

test('Tavily sources survive a Gemini failure with a structured partial status and empty claims', async () => {
  const diagnostics = { status: 'partial', queryCount: 2, successfulQueryCount: 1, failedQueryCount: 1, resultCount: 1, usableSourceCount: 1, queries: [] }
  const result = await createCandidateResearch({ candidateName: 'A Candidate', region: 'Punjab' }, {
    searchPublicSources: async () => ({ sources: [{ ...source, content: 'Retrieved source text.' }], diagnostics }),
    extractStructuredEvidence: async () => { throw Object.assign(new Error('temporary provider outage'), { code: 'GEMINI_UNAVAILABLE', status: 503 }) },
  })

  assert.equal(result.status, 'search_succeeded_extraction_failed')
  assert.equal(result.searchStatus, 'partial')
  assert.deepEqual(result.searchDiagnostics, diagnostics)
  assert.equal(result.extractionStatus, 'failed')
  assert.deepEqual(result.providerError, {
    provider: 'gemini',
    code: 'GEMINI_UNAVAILABLE',
    message: 'Gemini is temporarily unavailable. Sources were retrieved, but no claims were generated.',
  })
  assert.equal(result.sourceCount, 1)
  assert.equal(result.sources[0].url, source.url)
  assert.equal('content' in result.sources[0], false)
  assert.match(result.limitations.at(-1), /source references only/)
  assert.deepEqual(getResearchReport(result.researchId), Object.fromEntries(Object.entries(result).filter(([key]) => key !== 'researchId')))
})

test('both providers succeeding returns extracted claims linked to a retrieved source', async () => {
  const claim = { text: 'Served as a member.', sourceId: source.sourceId, sourceUrl: source.url, kind: 'documented_record' }
  const result = await createCandidateResearch({ candidateName: 'A Candidate', region: null }, {
    searchPublicSources: async () => [source],
    extractStructuredEvidence: async () => ({ ...emptyExtraction, politicalHistory: [claim] }),
  })

  assert.equal(result.status, 'completed_with_retrieved_sources')
  assert.equal(result.searchStatus, 'succeeded')
  assert.equal(result.extractionStatus, 'succeeded')
  assert.equal(result.providerError, null)
  assert.equal(result.politicalHistory[0].sourceId, source.sourceId)
  assert.equal(result.politicalHistory[0].sourceUrl, source.url)
})

test('Tavily failure stops before Gemini extraction and remains a provider error', async () => {
  let extractionCalled = false
  await assert.rejects(createCandidateResearch({ candidateName: 'A Candidate', region: null }, {
    searchPublicSources: async () => { throw Object.assign(new Error('search unavailable'), { code: 'TAVILY_UNAVAILABLE', status: 502 }) },
    extractStructuredEvidence: async () => { extractionCalled = true; return emptyExtraction },
  }), { code: 'TAVILY_UNAVAILABLE', status: 502 })
  assert.equal(extractionCalled, false)
})

test('Gemini failure never creates fallback or mock political claims', async () => {
  const result = await createCandidateResearch({ candidateName: 'A Candidate', region: null }, {
    searchPublicSources: async () => [source],
    extractStructuredEvidence: async () => { throw new Error('provider failure') },
  })

  for (const category of Object.keys(emptyExtraction)) assert.deepEqual(result[category], [])
  assert.equal(result.extractionStatus, 'failed')
  assert.equal(result.providerError.code, 'GEMINI_EXTRACTION_FAILED')
})

test('provider rate limit is translated into a safe actionable error', async () => {
  await assert.rejects(searchPublicSources('A Candidate', null, {
    fetchImpl: async () => new Response(JSON.stringify({ error: 'limited' }), { status: 429 }), provider: tavilyProvider, sourceRegistry: [],
  }), (error) => {
    assert.equal(error.code, 'TAVILY_SEARCH_FAILED')
    assert.equal(error.status, 502)
    assert.ok(error.details.searchDiagnostics.queries.every(({ error: item }) => item.code === 'TAVILY_RATE_LIMITED'))
    return true
  })
  await assert.rejects(extractStructuredEvidence([source], {
    fetchImpl: async () => new Response(JSON.stringify({ error: { message: 'limited' } }), { status: 429 }), provider: geminiProvider,
  }), { code: 'GEMINI_RATE_LIMITED', status: 503 })
})

test('Gemini 503 is returned without retrying the provider', async () => {
  let calls = 0
  await assert.rejects(extractStructuredEvidence([source], {
    fetchImpl: async () => { calls += 1; return new Response(JSON.stringify({ error: { message: 'temporary overload' } }), { status: 503 }) },
    provider: geminiProvider,
  }), { code: 'GEMINI_UNAVAILABLE', status: 503 })
  assert.equal(calls, 1)
})

function tavilyResult(url = 'https://example.gov.pk/candidate') {
  return { results: [{ title: 'Candidate source', url, raw_content: 'Retrieved source text.', published_date: '2025-01-01', score: 0.9 }] }
}

function timeoutFetch() {
  return (_url, { signal }) => new Promise((_, reject) => {
    const abort = () => {
      const error = new Error('aborted')
      error.name = 'AbortError'
      reject(error)
    }
    if (signal.aborted) abort()
    else signal.addEventListener('abort', abort, { once: true })
  })
}

test('Tavily preserves first query sources when the second query times out', async () => {
  const fetchImpl = async (_url, options) => JSON.parse(options.body).query.includes('official record')
    ? new Response(new ReadableStream({
      start(controller) {
        options.signal.addEventListener('abort', () => {
          const error = new Error('body read aborted')
          error.name = 'AbortError'
          controller.error(error)
        }, { once: true })
      },
    }), { status: 200 })
    : new Response(JSON.stringify(tavilyResult()), { status: 200 })
  const result = await searchPublicSources('A Candidate', null, { fetchImpl, provider: tavilyProvider, sourceRegistry: [], timeoutMs: 8 })
  assert.equal(result.sources.length, 1)
  assert.equal(result.diagnostics.status, 'partial')
  assert.deepEqual(result.diagnostics.queries.map(({ status }) => status), ['succeeded', 'failed'])
  assert.equal(result.diagnostics.queries[0].httpStatus, 200)
  assert.equal(result.diagnostics.queries[0].resultCount, 1)
  assert.equal(result.diagnostics.queries[1].error.code, 'TAVILY_TIMEOUT')
  assert.equal(result.diagnostics.queries[1].httpStatus, 200)
  assert.ok(result.diagnostics.queries.every(({ durationMs }) => Number.isInteger(durationMs) && durationMs >= 0))
})

test('Tavily preserves second query sources when the first query times out', async () => {
  const fetchImpl = async (_url, options) => JSON.parse(options.body).query.includes('official record')
    ? new Response(JSON.stringify(tavilyResult('https://example.gov.pk/official')), { status: 200 })
    : timeoutFetch()(_url, options)
  const result = await searchPublicSources('A Candidate', null, { fetchImpl, provider: tavilyProvider, sourceRegistry: [], timeoutMs: 8 })
  assert.equal(result.sources.length, 1)
  assert.equal(result.sources[0].url, 'https://example.gov.pk/official')
  assert.equal(result.diagnostics.status, 'partial')
  assert.deepEqual(result.diagnostics.queries.map(({ status }) => status), ['failed', 'succeeded'])
  assert.equal(result.diagnostics.queries[0].error.code, 'TAVILY_TIMEOUT')
  assert.equal(result.diagnostics.queries[1].httpStatus, 200)
})

test('Tavily returns structured diagnostics when both queries fail', async () => {
  await assert.rejects(searchPublicSources('A Candidate', null, {
    fetchImpl: timeoutFetch(), provider: tavilyProvider, sourceRegistry: [], timeoutMs: 8,
  }), (error) => {
    assert.equal(error.code, 'TAVILY_SEARCH_FAILED')
    assert.equal(error.status, 502)
    assert.equal(error.details.searchDiagnostics.status, 'failed')
    assert.equal(error.details.searchDiagnostics.failedQueryCount, 2)
    assert.deepEqual(error.details.searchDiagnostics.queries.map(({ error: item }) => item.code), ['TAVILY_TIMEOUT', 'TAVILY_TIMEOUT'])
    return true
  })
})

test('Gemini failure after partial Tavily success retains sources and returns no claims', async () => {
  const fetchImpl = async (_url, options) => JSON.parse(options.body).query.includes('official record')
    ? timeoutFetch()(_url, options)
    : new Response(JSON.stringify(tavilyResult()), { status: 200 })
  const result = await createCandidateResearch({ candidateName: 'A Candidate', region: null }, {
    searchPublicSources: (name, region) => searchPublicSources(name, region, { fetchImpl, provider: tavilyProvider, sourceRegistry: [], timeoutMs: 8 }),
    extractStructuredEvidence: async () => { throw Object.assign(new Error('provider outage'), { code: 'GEMINI_UNAVAILABLE' }) },
  })
  assert.equal(result.status, 'search_succeeded_extraction_failed')
  assert.equal(result.searchStatus, 'partial')
  assert.equal(result.searchDiagnostics.successfulQueryCount, 1)
  assert.equal(result.sourceCount, 1)
  assert.equal(result.sources[0].url, 'https://example.gov.pk/candidate')
  for (const category of Object.keys(emptyExtraction)) assert.deepEqual(result[category], [])
})

test('Gemini timeout is classified and makes exactly one provider request', async () => {
  let calls = 0
  const fetchImpl = (_url, { signal }) => new Promise((_, reject) => {
    calls += 1
    const abort = () => {
      const error = new Error('aborted')
      error.name = 'AbortError'
      reject(error)
    }
    if (signal.aborted) abort()
    else signal.addEventListener('abort', abort, { once: true })
  })

  await assert.rejects(extractStructuredEvidence([source], {
    fetchImpl, provider: geminiProvider, timeoutMs: 5,
  }), { code: 'GEMINI_TIMEOUT', status: 504 })
  assert.equal(calls, 1)
})

test('candidate report retains retrieved sources and empty claims when real extraction adapter times out', async () => {
  const result = await createCandidateResearch({ candidateName: 'A Candidate', region: null }, {
    searchPublicSources: async () => ({ sources: [source], diagnostics: { status: 'succeeded', queryCount: 2, successfulQueryCount: 2, failedQueryCount: 0, resultCount: 1, usableSourceCount: 1, queries: [] } }),
    extractStructuredEvidence: (sources, options) => extractStructuredEvidence(sources, { ...options, fetchImpl: timeoutFetch(), provider: geminiProvider, timeoutMs: 5 }),
  })
  assert.equal(result.status, 'search_succeeded_extraction_failed')
  assert.equal(result.extractionStatus, 'failed')
  assert.equal(result.sourceCount, 1)
  assert.equal(result.sources[0].url, source.url)
  for (const category of Object.keys(emptyExtraction)) assert.deepEqual(result[category], [])
})

test('Gemini response-body timeout remains active after headers arrive', async () => {
  let calls = 0
  let aborted = false
  const fetchImpl = async (_url, { signal }) => {
    calls += 1
    const body = new ReadableStream({
      start(controller) {
        signal.addEventListener('abort', () => {
          aborted = true
          const error = new Error('aborted')
          error.name = 'AbortError'
          controller.error(error)
        }, { once: true })
      },
    })
    return new Response(body, { status: 200 })
  }

  await assert.rejects(extractStructuredEvidence([source], {
    fetchImpl, provider: geminiProvider, timeoutMs: 5,
  }), { code: 'GEMINI_TIMEOUT', status: 504 })
  assert.equal(aborted, true)
  assert.equal(calls, 1)
})

test('malformed Gemini output fails closed with a structured provider error', async () => {
  await assert.rejects(extractStructuredEvidence([source], {
    fetchImpl: async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '{not-json' }] } }] }), { status: 200 }), provider: geminiProvider,
  }), { code: 'GEMINI_MALFORMED_RESPONSE', status: 502 })
  await assert.rejects(extractStructuredEvidence([source], {
    fetchImpl: async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({}) }] } }] }), { status: 200 }), provider: geminiProvider,
  }), { code: 'GEMINI_MALFORMED_RESPONSE', status: 502 })
})

