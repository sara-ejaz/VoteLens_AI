import assert from 'node:assert/strict'
import { readdir } from 'node:fs/promises'
import { once } from 'node:events'
import test from 'node:test'
import app from '../app.js'
import { officialSources } from '../config/sourceRegistry.js'
import { getProviderStatus } from '../services/providerStatus.service.js'
import { createLegalRecord } from '../services/legalHistory.service.js'
import { uploadTempDir } from '../middleware/uploadImage.js'
import { createEvidenceClaim, preserveSourceClaims } from '../services/evidence.service.js'
import { validateSourceUrl } from '../utils/sourceUrl.js'

async function withServer(run) {
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  try {
    await run(`http://127.0.0.1:${address.port}`)
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
  }
}

test('candidate research validates input and requires Tavily before searching', async () => {
  await withServer(async (baseUrl) => {
    const invalid = await fetch(`${baseUrl}/api/research/candidates`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ candidateName: ' ' }),
    })
    assert.equal(invalid.status, 400)
    assert.equal((await invalid.json()).code, 'INVALID_CANDIDATE_NAME')

    const providers = getProviderStatus()
    // Never issue a real provider request from this test when Tavily credentials exist.
    if (!providers.webSearch.configured) {
      const valid = await fetch(`${baseUrl}/api/research/candidates`, {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ candidateName: 'Test Candidate', region: 'Punjab' }),
      })
      assert.equal(valid.status, 503)
      const result = await valid.json()
      assert.equal(result.code, 'RESEARCH_PROVIDER_NOT_CONFIGURED')
      assert.ok(result.details.missingProviders.includes('webSearch'))
      assert.equal(JSON.stringify(result).includes('apiKey'), false)
    }
  })
})

test('health endpoint is available in the modular API app', async () => {
  await withServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/health`)
    assert.equal(response.status, 200)
    assert.equal((await response.json()).status, 'ok')
  })
})

test('source status lists official source registry without claiming it was checked', async () => {
  assert.equal(officialSources.length, 7)
  await withServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/sources/status`)
    assert.equal(response.status, 200)
    const status = await response.json()
    assert.equal(status.registry.sources.length, 7)
    assert.ok(status.registry.sources.every((source) => source.status === 'not_checked'))
    assert.equal(status.providers.webSearch.configured, getProviderStatus().webSearch.configured)
  })
})

test('evidence source URLs must be public HTTPS URLs', () => {
  assert.equal(validateSourceUrl('https://ecp.gov.pk/'), 'https://ecp.gov.pk/')
  assert.equal(validateSourceUrl('http://example.com/'), null)
  assert.equal(validateSourceUrl('https://localhost/private'), null)
  assert.throws(() => createEvidenceClaim({
    claimText: 'unsupported claim', sourceTitle: 'Unavailable', sourceUrl: 'javascript:alert(1)', evidenceType: 'news_report',
  }), { code: 'INVALID_SOURCE_URL' })
})

test('conflicting source claims remain separate with their original sources', () => {
  const claims = preserveSourceClaims([
    { claimText: 'test claim one', sourceTitle: 'Source one', sourceUrl: 'https://na.gov.pk/', evidenceType: 'official_record' },
    { claimText: 'test claim two', sourceTitle: 'Source two', sourceUrl: 'https://ecp.gov.pk/', evidenceType: 'official_record' },
  ])
  assert.equal(claims.length, 2)
  assert.deepEqual(claims.map((claim) => claim.claimText), ['test claim one', 'test claim two'])
  assert.deepEqual(claims.map((claim) => claim.sourceTitle), ['Source one', 'Source two'])
})

test('legal records preserve allegations as unproven and unknown status as unverifiable', () => {
  const allegation = createLegalRecord({ caseTitle: 'Example case', currentStatus: 'Allegation' })
  assert.equal(allegation.currentStatus, 'Allegation')
  assert.equal(allegation.allegationIsProvenFact, false)
  assert.equal(createLegalRecord({ currentStatus: 'Made up' }).currentStatus, 'Unable to Verify')
  assert.equal(createLegalRecord({}).caseNumber, null)
})

test('reference images are validated and deleted after receipt', async () => {
  await withServer(async (baseUrl) => {
    const form = new FormData()
    form.append('photo', new Blob([Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10])], { type: 'image/png' }), 'reference.png')
    const response = await fetch(`${baseUrl}/api/research/reference-image`, { method: 'POST', body: form })
    assert.equal(response.status, 202)
    const result = await response.json()
    assert.equal(result.status, 'validated_and_discarded')
    assert.match(result.message, /not used to identify a person/)
    assert.deepEqual(await readdir(uploadTempDir), [])
  })
})

test('invalid image bytes are rejected and temporary file is still deleted', async () => {
  await withServer(async (baseUrl) => {
    const form = new FormData()
    form.append('photo', new Blob(['not actually an image'], { type: 'image/png' }), 'invalid.png')
    const response = await fetch(`${baseUrl}/api/research/reference-image`, { method: 'POST', body: form })
    assert.equal(response.status, 400)
    assert.equal((await response.json()).code, 'INVALID_IMAGE_CONTENT')
    assert.deepEqual(await readdir(uploadTempDir), [])
  })
})

test('report sections never manufacture records for unknown research ids', async () => {
  await withServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/research/not-a-real-id/legal-history`)
    assert.equal(response.status, 404)
    assert.equal((await response.json()).code, 'RESEARCH_NOT_FOUND')
  })
})

test('provider status does not reveal credential values', () => {
  const status = getProviderStatus()
  assert.deepEqual(Object.keys(status), ['webSearch', 'imageSearch', 'structuredExtraction'])
  assert.ok(Object.values(status).every((provider) => !('apiKey' in provider)))
})

test('provider health endpoint reports configuration without returning credentials', async () => {
  await withServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/providers/status`)
    assert.equal(response.status, 200)
    const payload = await response.json()
    assert.deepEqual(Object.keys(payload.providers), ['webSearch', 'imageSearch', 'structuredExtraction'])
    assert.equal(JSON.stringify(payload).includes('apiKey'), false)
    assert.equal(JSON.stringify(payload).includes('test-key'), false)
  })
})
