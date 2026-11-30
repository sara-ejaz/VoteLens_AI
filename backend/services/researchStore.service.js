import { randomUUID } from 'node:crypto'
import { config } from '../config/env.js'

const reports = new Map()

export function storeResearchReport(report) {
  clearExpiredResearch()
  const researchId = randomUUID()
  const ttl = Number.isFinite(config.researchTtlSeconds) && config.researchTtlSeconds > 0 ? config.researchTtlSeconds : 900
  const maxReports = Number.isInteger(config.maxStoredReports) && config.maxStoredReports > 0 ? config.maxStoredReports : 500
  // Map preserves insertion order, so the first key is the oldest report.
  while (reports.size >= maxReports) reports.delete(reports.keys().next().value)
  reports.set(researchId, { report, expiresAt: Date.now() + ttl * 1000 })
  return researchId
}

export function getResearchReport(researchId) {
  const entry = reports.get(researchId)
  if (!entry) return null
  if (entry.expiresAt <= Date.now()) {
    reports.delete(researchId)
    return null
  }
  return entry.report
}

export function clearExpiredResearch(now = Date.now()) {
  for (const [researchId, entry] of reports) if (entry.expiresAt <= now) reports.delete(researchId)
}
