import assert from 'node:assert/strict'
import { once } from 'node:events'
import test from 'node:test'
import express from 'express'
import app from '../app.js'
import { errorHandler } from '../middleware/errorHandler.js'
import { createRateLimiter } from '../middleware/rateLimit.js'
import { createComparisonRouter } from '../routes/comparison.routes.js'
import { createCandidateResearch } from '../services/candidateResearch.service.js'
import { analyzeWithGemini, claimFreshness, clearComparisonResearchCache, createCandidateComparison } from '../services/candidateComparison.service.js'
import { getResearchReport } from '../services/researchStore.service.js'
import { validateComparisonRequest } from '../utils/requestValidation.js'

const NOW = Date.parse('2026-06-01T00:00:00.000Z')
const categories = ['candidateIdentity', 'education', 'politicalHistory', 'achievements', 'legalHistory', 'assets', 'manifestoAndPromises', 'politicalIssueFocus']

// Each politician gets distinct source URLs that both start at source-1, so a mix-up would be detectable.
function sourcesFor(slug) {
  return [1, 2].map((n) => ({
    sourceId: `source-${n}`, title: `${slug} record ${n}`, url: `https://example.gov.pk/${slug}/${n}`, publisher: 'example.gov.pk',
    publicationDate: n === 1 ? '2026-01-15' : '2019-03-01', retrievedAt: '2026-05-31T00:00:00.000Z',
    content: `Raw page text about ${slug} ${n}`, sourceType: 'official', relevance: 0.9,
  }))
}

function claim(text, sourceId, sources, extra = {}) {
  const source = sources.find((item) => item.sourceId === sourceId)
  return { text, sourceId, kind: 'documented_record', sourceUrl: source.url, sourceTitle: source.title, publisher: source.publisher, publicationDate: source.publicationDate, retrievedAt: source.retrievedAt, ...extra }
}

const profiles = {
  'Alpha Candidate': (sources) => ({
    education: [claim('Holds a law degree.', 'source-1', sources)],
    politicalHistory: [claim('Served in the Punjab Assembly.', 'source-2', sources)],
    legalHistory: [claim('Faces a corruption allegation.', 'source-1', sources, { legalStatus: 'Allegation', allegationIsProvenFact: false, statusAsOf: '2026-01-15' })],
    assets: [claim('Declared agricultural land.', 'source-2', sources)],
  }),
  'Beta Candidate': (sources) => ({
    education: [claim('Holds a law degree.', 'source-1', sources)],
    politicalHistory: [claim('Served in the National Assembly.', 'source-1', sources)],
    legalHistory: [claim('Was acquitted in a case.', 'source-2', sources, { legalStatus: 'Acquitted', allegationIsProvenFact: false })],
  }),
}

function stubbedResearch({ failFor = [], delays = {}, calls = [] } = {}) {
  return (search) => {
    calls.push(search.candidateName)
    return createCandidateResearch(search, {
      searchPublicSources: async (name) => {
        await new Promise((resolve) => setTimeout(resolve, delays[name] || 0))
        if (failFor.includes(name)) throw Object.assign(new Error('upstream said: key=SECRET internal detail'), { code: 'TAVILY_SEARCH_FAILED', status: 502 })
        return { sources: sourcesFor(name.split(' ')[0].toLowerCase()), diagnostics: { status: 'succeeded', queryCount: 2, successfulQueryCount: 2, failedQueryCount: 0, resultCount: 2, usableSourceCount: 2, queries: [] } }
      },
      extractStructuredEvidence: async (sources, { candidateName }) => {
        const found = (profiles[candidateName] || (() => ({})))(sources)
        return Object.fromEntries(categories.map((key) => [key, found[key]?.length ? found[key] : 'Not found in retrieved sources']))
      },
    })
  }
}

const request = { candidateA: { candidateName: 'Alpha Candidate', region: 'Punjab' }, candidateB: { candidateName: 'Beta Candidate', region: null } }

async function listen(server, run) {
  const instance = server.listen(0, '127.0.0.1')
  await once(instance, 'listening')
  try { await run(`http://127.0.0.1:${instance.address().port}`) } finally { await new Promise((resolve) => instance.close(resolve)) }
}

const post = (base, body) => fetch(`${base}/api/research/compare`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })

function stubApp(options) {
  const server = express()
  server.use(express.json())
  server.use('/api', createComparisonRouter({ providerCheck: () => ({ status: {}, missing: [] }), ...options }))
  server.use(errorHandler)
  return server
}

test.beforeEach(() => clearComparisonResearchCache())

test('1. successful comparison researches both politicians independently and keeps only source-supported statements', async () => {
  let prompt
  const result = await createCandidateComparison(request, {
    createCandidateResearch: stubbedResearch(),
    now: () => NOW,
    analyzeComparison: async (text) => {
      prompt = text
      return { statements: [
        { category: 'education', type: 'similarity', text: 'Both report holding a law degree.', claimIds: ['A.education.1', 'B.education.1'] },
        { category: 'politicalHistory', type: 'difference', text: 'A served in the Punjab Assembly; B served in the National Assembly.', claimIds: ['A.politicalHistory.1', 'B.politicalHistory.1'] },
        { category: 'education', type: 'difference', text: 'A is better qualified than B.', claimIds: ['A.education.1', 'B.education.1'] },
        { category: 'politicalHistory', type: 'difference', text: 'Only A served.', claimIds: ['A.politicalHistory.1'] },
        { category: 'education', type: 'similarity', text: 'Invented claim.', claimIds: ['A.education.9', 'B.education.1'] },
        { category: 'education', type: 'similarity', text: 'Cross-category citation.', claimIds: ['A.politicalHistory.1', 'B.education.1'] },
      ] }
    },
  })

  assert.equal(result.comparisonStatus, 'complete')
  assert.equal(result.candidates.a.candidateName, 'Alpha Candidate')
  assert.equal(result.candidates.a.region, 'Punjab')
  assert.equal(result.candidates.b.candidateName, 'Beta Candidate')
  assert.ok(result.candidates.a.report.sources.every((source) => source.url.includes('/alpha/')))
  assert.ok(result.candidates.b.report.sources.every((source) => source.url.includes('/beta/')))
  assert.ok(result.candidates.a.generatedAt && result.candidates.b.generatedAt)
  assert.equal(result.categories.length, 8)
  assert.deepEqual(result.categories.map((category) => category.label), ['Identity', 'Education', 'Political History', 'Achievements', 'Legal History', 'Assets', 'Promises', 'Issue Focus'])

  assert.equal(result.analysis.status, 'completed')
  assert.deepEqual(result.analysis.statements.map((statement) => statement.text), ['Both report holding a law degree.', 'A served in the Punjab Assembly; B served in the National Assembly.'])
  assert.equal(result.analysis.droppedStatementCount, 4)
  assert.equal(result.categories.find((category) => category.key === 'education').similarities.length, 1)
  assert.equal(result.categories.find((category) => category.key === 'politicalHistory').differences.length, 1)

  // The analysis prompt receives extracted claims only: no raw page content and no source URLs.
  assert.match(prompt, /A\.education\.1/)
  assert.equal(prompt.includes('Raw page text'), false)
  assert.equal(prompt.includes('https://'), false)
  assert.ok(result.limitations.some((item) => /does not rank/.test(item)))
  assert.equal(JSON.stringify(result).includes('"content"'), false)
})

test('2. missing candidate names are rejected before research runs', async () => {
  let compareCalled = false
  await listen(stubApp({ compare: async () => { compareCalled = true; return {} } }), async (base) => {
    for (const [body, side] of [[{}, 'a'], [{ candidateA: { candidateName: 'Alpha Candidate' } }, 'b'], [{ candidateA: { candidateName: '   ' }, candidateB: { candidateName: 'Beta Candidate' } }, 'a']]) {
      const response = await post(base, body)
      assert.equal(response.status, 400)
      const payload = await response.json()
      assert.equal(payload.code, 'MISSING_CANDIDATE')
      assert.equal(payload.details.candidate, side)
    }
    const short = await post(base, { candidateA: { candidateName: 'A' }, candidateB: { candidateName: 'Beta Candidate' } })
    assert.equal((await short.json()).code, 'INVALID_CANDIDATE_NAME')
  })
  assert.equal(compareCalled, false)
})

test('3. the same politician entered twice is rejected, but namesakes in different provinces are allowed', () => {
  assert.throws(() => validateComparisonRequest({ candidateA: { candidateName: 'Imran  Khan' }, candidateB: { candidateName: 'imran khan.' } }), { code: 'SAME_CANDIDATE', status: 400 })
  assert.throws(() => validateComparisonRequest({ candidateA: { candidateName: 'Imran Khan', region: 'Punjab' }, candidateB: { candidateName: 'Imran Khan' } }), { code: 'SAME_CANDIDATE' })
  assert.throws(() => validateComparisonRequest({ candidateA: { candidateName: 'Imran Khan', region: 'Punjab' }, candidateB: { candidateName: 'Imran Khan', region: 'Punjab' } }), { code: 'SAME_CANDIDATE' })
  const namesakes = validateComparisonRequest({ candidateA: { candidateName: 'Ali Khan', region: 'Punjab' }, candidateB: { candidateName: 'Ali Khan', region: 'Sindh' } })
  assert.deepEqual(namesakes.candidateB, { candidateName: 'Ali Khan', region: 'Sindh' })
})

test('4. one research failing returns an explicitly incomplete comparison with a safe error and no analysis', async () => {
  let analyzeCalled = false
  const result = await createCandidateComparison(request, {
    createCandidateResearch: stubbedResearch({ failFor: ['Beta Candidate'] }),
    analyzeComparison: async () => { analyzeCalled = true; return { statements: [] } },
  })
  assert.equal(result.comparisonStatus, 'incomplete')
  assert.equal(result.candidates.a.researchStatus, 'completed')
  assert.equal(result.candidates.b.researchStatus, 'failed')
  assert.equal(result.candidates.b.report, null)
  assert.equal(result.candidates.b.error.code, 'TAVILY_SEARCH_FAILED')
  assert.equal(JSON.stringify(result).includes('SECRET'), false)
  assert.equal(analyzeCalled, false)
  assert.equal(result.analysis.status, 'skipped')
  assert.match(result.incompleteReasons[0], /Research failed for Beta Candidate/)
  for (const category of result.categories) {
    assert.equal(category.coverage.b, 'unavailable')
    assert.match(category.evidenceNote, /Not compared: research did not complete for Beta Candidate/)
    assert.equal(category.similarities.length + category.differences.length, 0)
  }
})

test('5. both research requests failing returns a 502 with per-candidate safe errors', async () => {
  await assert.rejects(createCandidateComparison(request, {
    createCandidateResearch: stubbedResearch({ failFor: ['Alpha Candidate', 'Beta Candidate'] }),
  }), (error) => {
    assert.equal(error.status, 502)
    assert.equal(error.code, 'COMPARISON_RESEARCH_FAILED')
    assert.equal(error.details.candidates.a.error.code, 'TAVILY_SEARCH_FAILED')
    assert.equal(JSON.stringify(error.details).includes('SECRET'), false)
    return true
  })

  await listen(stubApp({ compare: (body) => createCandidateComparison(body, { createCandidateResearch: async () => { throw new Error('ECONNRESET at internal-host:443 apiKey=abc') } }) }), async (base) => {
    const response = await post(base, request)
    assert.equal(response.status, 502)
    const payload = await response.json()
    assert.equal(payload.code, 'COMPARISON_RESEARCH_FAILED')
    assert.equal(payload.details.candidates.b.error.code, 'RESEARCH_FAILED')
    assert.equal(JSON.stringify(payload).includes('apiKey'), false)
    assert.equal(JSON.stringify(payload).includes('internal-host'), false)
  })
})

test('6. missing information is shown as not found, never compared, with legal and asset caveats', async () => {
  const result = await createCandidateComparison(request, {
    createCandidateResearch: stubbedResearch(),
    analyzeComparison: async () => ({ statements: [
      { category: 'assets', type: 'difference', text: 'A declared land and B declared nothing.', claimIds: ['A.assets.1'] },
    ] }),
  })
  const assets = result.categories.find((category) => category.key === 'assets')
  assert.deepEqual(assets.coverage, { a: 'found', b: 'not_found' })
  assert.equal(assets.differences.length, 0)
  assert.match(assets.evidenceNote, /Information not found for Beta Candidate/)
  assert.match(assets.evidenceNote, /not evidence of zero assets/)
  assert.equal(result.candidates.b.report.assets, 'Not found in retrieved sources')

  const identity = result.categories.find((category) => category.key === 'candidateIdentity')
  assert.deepEqual(identity.coverage, { a: 'not_found', b: 'not_found' })
  assert.match(identity.evidenceNote, /Information not found for Alpha Candidate and Beta Candidate/)

  // Neither side with any shared category → analysis is explicitly skipped as insufficient evidence.
  const sparse = await createCandidateComparison({ candidateA: { candidateName: 'Gamma Person' }, candidateB: { candidateName: 'Delta Person' } }, {
    createCandidateResearch: stubbedResearch(),
    analyzeComparison: async () => { throw new Error('should not be called') },
  })
  assert.equal(sparse.analysis.status, 'skipped')
  assert.match(sparse.analysis.message, /Insufficient evidence/)
})

test('7. source IDs and metadata are preserved per politician and stored reports are not mutated', async () => {
  const result = await createCandidateComparison(request, {
    createCandidateResearch: stubbedResearch(),
    analyzeComparison: async () => ({ statements: [
      { category: 'education', type: 'similarity', text: 'Both report holding a law degree.', claimIds: ['A.education.1', 'B.education.1'] },
    ] }),
  })
  const [citationA, citationB] = result.analysis.statements[0].citations
  // Both sides cite "source-1", but each resolves to its own politician's source.
  assert.deepEqual([citationA.side, citationA.sourceId, citationA.sourceUrl], ['a', 'source-1', 'https://example.gov.pk/alpha/1'])
  assert.deepEqual([citationB.side, citationB.sourceId, citationB.sourceUrl], ['b', 'source-1', 'https://example.gov.pk/beta/1'])
  assert.equal(citationA.sourceTitle, 'alpha record 1')
  assert.equal(citationA.publicationDate, '2026-01-15')

  const claimA = result.candidates.a.report.education[0]
  assert.equal(claimA.sourceId, 'source-1')
  assert.equal(claimA.sourceUrl, 'https://example.gov.pk/alpha/1')
  assert.equal(claimA.claimId, 'A.education.1')
  const stored = getResearchReport(result.candidates.a.researchId)
  assert.equal(stored.candidateName, 'Alpha Candidate')
  assert.equal('claimId' in stored.education[0], false)
  assert.equal('freshness' in stored.education[0], false)
})

test('8. legal statuses stay distinct and allegations are never restated as convictions', async () => {
  const result = await createCandidateComparison(request, {
    createCandidateResearch: stubbedResearch(),
    analyzeComparison: async () => ({ statements: [
      { category: 'legalHistory', type: 'difference', text: 'A was convicted while B was acquitted.', claimIds: ['A.legalHistory.1', 'B.legalHistory.1'] },
      { category: 'legalHistory', type: 'difference', text: 'A is guilty of corruption.', claimIds: ['A.legalHistory.1', 'B.legalHistory.1'] },
      { category: 'legalHistory', type: 'difference', text: 'A source reports an allegation against A; another source reports B was acquitted in a case.', claimIds: ['A.legalHistory.1', 'B.legalHistory.1'] },
    ] }),
  })
  const legal = result.categories.find((category) => category.key === 'legalHistory')
  assert.deepEqual(legal.legalStatusSummary, { a: [{ status: 'Allegation', count: 1 }], b: [{ status: 'Acquitted', count: 1 }] })
  assert.equal(legal.differences.length, 1)
  assert.match(legal.differences[0].text, /allegation/)
  assert.deepEqual(legal.differences[0].citations.map((citation) => citation.legalStatus), ['Allegation', 'Acquitted'])
  const allegation = result.candidates.a.report.legalHistory[0]
  assert.equal(allegation.legalStatus, 'Allegation')
  assert.equal(allegation.allegationIsProvenFact, false)
})

test('9. possibly outdated and undated claims are flagged', async () => {
  assert.equal(claimFreshness({ publicationDate: '2019-03-01' }, 'politicalHistory', NOW).status, 'possibly_outdated')
  assert.equal(claimFreshness({ publicationDate: '2026-01-15' }, 'politicalHistory', NOW).status, 'recent')
  assert.equal(claimFreshness({ publicationDate: null }, 'education', NOW).status, 'undated')
  // Legal and asset claims use a shorter 12-month window, and legal claims prefer the status date.
  assert.equal(claimFreshness({ publicationDate: '2025-03-01' }, 'assets', NOW).status, 'possibly_outdated')
  assert.equal(claimFreshness({ publicationDate: '2025-03-01' }, 'education', NOW).status, 'recent')
  const legal = claimFreshness({ publicationDate: '2026-05-01', statusAsOf: '2024-01-01' }, 'legalHistory', NOW)
  assert.deepEqual([legal.status, legal.basis, legal.date], ['possibly_outdated', 'statusAsOf', '2024-01-01'])
  // Undated legal/asset claims fall back to the latest year in their own text; other categories do not.
  const undatedConviction = claimFreshness({ text: 'In June 2018 she was sentenced to 7 years.', publicationDate: null }, 'legalHistory', NOW)
  assert.deepEqual([undatedConviction.status, undatedConviction.basis, undatedConviction.date], ['possibly_outdated', 'mentionedYear', '2018'])
  assert.equal(claimFreshness({ text: 'Declared assets for 2026.', publicationDate: null }, 'assets', NOW).status, 'undated')
  assert.equal(claimFreshness({ text: 'Born in 1973.', publicationDate: null }, 'candidateIdentity', NOW).status, 'undated')

  const result = await createCandidateComparison(request, { createCandidateResearch: stubbedResearch(), now: () => NOW, analyzeComparison: async () => ({ statements: [] }) })
  assert.equal(result.candidates.a.report.politicalHistory[0].freshness.status, 'possibly_outdated')
  assert.equal(result.candidates.a.report.education[0].freshness.status, 'recent')
  assert.deepEqual(result.categories.find((category) => category.key === 'politicalHistory').possiblyOutdatedOrUndatedCounts, { a: 1, b: 0 })
  assert.equal(result.analysis.status, 'completed')
  assert.match(result.categories.find((category) => category.key === 'education').evidenceNote, /no source-supported similarity or difference/)
})

test('10. comparison shares the research rate-limit budget at cost 2 and validation does not consume it', async () => {
  const limiter = createRateLimiter({ windowMs: 60000, max: 3 })
  const server = stubApp({ limiter: limiter.withCost(2), compare: async () => ({ ok: true }) })
  server.post('/api/research/candidates', limiter, (_request, response) => response.json({ ok: true }))
  await listen(server, async (base) => {
    for (let index = 0; index < 5; index += 1) {
      const invalid = await post(base, { candidateA: { candidateName: 'Alpha Candidate', region: 'Atlantis' }, candidateB: { candidateName: 'Beta Candidate' } })
      assert.equal(invalid.status, 400)
      assert.equal((await invalid.json()).code, 'INVALID_REGION')
    }
    const same = await post(base, { candidateA: { candidateName: 'Alpha Candidate' }, candidateB: { candidateName: 'alpha candidate' } })
    assert.equal((await same.json()).code, 'SAME_CANDIDATE')

    const first = await post(base, request)
    assert.equal(first.status, 200)
    assert.equal(first.headers.get('ratelimit-remaining'), '1')
    assert.equal((await fetch(`${base}/api/research/candidates`, { method: 'POST' })).status, 200)
    const blocked = await post(base, request)
    assert.equal(blocked.status, 429)
    assert.equal((await blocked.json()).code, 'RATE_LIMITED')
    assert.ok(Number(blocked.headers.get('retry-after')) > 0)
  })

  await listen(app, async (base) => {
    const response = await post(base, { candidateA: { candidateName: 'Alpha Candidate' } })
    assert.equal(response.status, 400)
    assert.equal((await response.json()).code, 'MISSING_CANDIDATE')
    const notObject = await fetch(`${base}/api/research/compare`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '[]' })
    assert.equal((await notObject.json()).code, 'INVALID_REQUEST')
  })
})

test('results stay bound to the correct side when research finishes out of order', async () => {
  const result = await createCandidateComparison(request, {
    createCandidateResearch: stubbedResearch({ delays: { 'Alpha Candidate': 40, 'Beta Candidate': 0 } }),
    analyzeComparison: async () => ({ statements: [] }),
  })
  assert.equal(result.candidates.a.report.candidateName, 'Alpha Candidate')
  assert.equal(result.candidates.b.report.candidateName, 'Beta Candidate')
  assert.ok(result.candidates.a.report.sources.every((source) => source.url.includes('/alpha/')))
})

test('a research result for the wrong politician is discarded instead of being attached to a side', async () => {
  const research = stubbedResearch()
  const result = await createCandidateComparison(request, {
    createCandidateResearch: (search) => research(search.candidateName === 'Beta Candidate' ? { candidateName: 'Alpha Candidate', region: null } : search),
    analyzeComparison: async () => ({ statements: [] }),
  })
  assert.equal(result.candidates.b.researchStatus, 'failed')
  assert.equal(result.candidates.b.error.code, 'RESEARCH_MISMATCH')
  assert.equal(result.candidates.b.report, null)
  assert.equal(result.comparisonStatus, 'incomplete')
})

test('recent successful research is reused instead of repeating paid provider calls', async () => {
  const calls = []
  const adapters = { createCandidateResearch: stubbedResearch({ calls }), analyzeComparison: async () => ({ statements: [] }) }
  const first = await createCandidateComparison(request, adapters)
  const second = await createCandidateComparison({ candidateA: { candidateName: 'alpha  candidate', region: 'Punjab' }, candidateB: { candidateName: 'Gamma Person' } }, adapters)
  assert.deepEqual(calls, ['Alpha Candidate', 'Beta Candidate', 'Gamma Person'])
  assert.equal(second.candidates.a.reusedRecentResearch, true)
  assert.equal(second.candidates.a.researchId, first.candidates.a.researchId)
  assert.equal(second.candidates.a.generatedAt, first.candidates.a.generatedAt)
})

test('analysis provider failure keeps the side-by-side findings and reports a safe message', async () => {
  const result = await createCandidateComparison(request, {
    createCandidateResearch: stubbedResearch(),
    analyzeComparison: async () => { throw Object.assign(new Error('raw provider body'), { code: 'GEMINI_TIMEOUT' }) },
  })
  assert.equal(result.comparisonStatus, 'complete')
  assert.equal(result.analysis.status, 'failed')
  assert.match(result.analysis.message, /timed out.*unaffected/)
  assert.equal(JSON.stringify(result).includes('raw provider body'), false)
  assert.equal(result.candidates.a.report.education.length, 1)
})

test('Gemini comparison analysis uses one structured request and fails closed on malformed output', async () => {
  const provider = { provider: 'gemini', apiUrl: 'https://generativelanguage.googleapis.com/v1beta/models', apiKey: 'test-key', model: 'gemini-test-model' }
  let calls = 0
  let body
  const ok = await analyzeWithGemini('prompt text', {
    provider,
    fetchImpl: async (_url, options) => {
      calls += 1
      body = JSON.parse(options.body)
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ statements: [] }) }] } }] }), { status: 200 })
    },
  })
  assert.deepEqual(ok, { statements: [] })
  assert.equal(calls, 1)
  assert.equal(body.generationConfig.responseMimeType, 'application/json')
  assert.ok(body.generationConfig.responseJsonSchema.properties.statements)

  await assert.rejects(analyzeWithGemini('prompt', {
    provider, fetchImpl: async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '{}' }] } }] }), { status: 200 }),
  }), { code: 'GEMINI_MALFORMED_RESPONSE' })
  await assert.rejects(analyzeWithGemini('prompt', {
    provider, fetchImpl: async () => new Response('{}', { status: 429 }),
  }), { code: 'GEMINI_RATE_LIMITED' })
})
