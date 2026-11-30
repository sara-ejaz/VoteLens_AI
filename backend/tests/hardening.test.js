import assert from 'node:assert/strict'
import { once } from 'node:events'
import test from 'node:test'
import express from 'express'
import app from '../app.js'
import { createRateLimiter } from '../middleware/rateLimit.js'
import { errorHandler } from '../middleware/errorHandler.js'
import { storeResearchReport, getResearchReport } from '../services/researchStore.service.js'
import { config } from '../config/env.js'

async function listen(server, run) {
  const instance = server.listen(0, '127.0.0.1')
  await once(instance, 'listening')
  try { await run(`http://127.0.0.1:${instance.address().port}`) } finally { await new Promise((resolve) => instance.close(resolve)) }
}

test('rate limiter returns 429 with Retry-After after the limit is reached', async () => {
  const limited = express()
  limited.post('/x', createRateLimiter({ windowMs: 60000, max: 2 }), (_req, res) => res.json({ ok: true }))
  limited.use(errorHandler)
  await listen(limited, async (base) => {
    assert.equal((await fetch(`${base}/x`, { method: 'POST' })).status, 200)
    assert.equal((await fetch(`${base}/x`, { method: 'POST' })).status, 200)
    const blocked = await fetch(`${base}/x`, { method: 'POST' })
    assert.equal(blocked.status, 429)
    assert.ok(Number(blocked.headers.get('retry-after')) > 0)
    assert.equal((await blocked.json()).code, 'RATE_LIMITED')
  })
})

test('research store evicts the oldest report when the cap is reached', () => {
  const first = storeResearchReport({ marker: 'first' })
  for (let index = 0; index < config.maxStoredReports; index += 1) storeResearchReport({ marker: index })
  assert.equal(getResearchReport(first), null)
})

test('evidence and public-records sections read real report keys', async () => {
  const id = storeResearchReport({ sources: [{ sourceId: 'source-1' }], assets: [{ text: 'Declared asset' }] })
  await listen(app, async (base) => {
    assert.deepEqual(await (await fetch(`${base}/api/research/${id}/evidence`)).json(), [{ sourceId: 'source-1' }])
    assert.deepEqual(await (await fetch(`${base}/api/research/${id}/public-records`)).json(), [{ text: 'Declared asset' }])
    const root = await fetch(`${base}/`)
    assert.equal(root.status, 200)
    assert.equal(root.headers.get('x-content-type-options'), 'nosniff')
  })
})
