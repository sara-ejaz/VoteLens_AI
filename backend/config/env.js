import dotenv from 'dotenv'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const backendDirectory = resolve(dirname(fileURLToPath(import.meta.url)), '..')
dotenv.config({ path: resolve(backendDirectory, '.env') })

const parsedPort = Number.parseInt(process.env.PORT || '3002', 10)

export const config = Object.freeze({
  port: Number.isInteger(parsedPort) && parsedPort > 0 ? parsedPort : 3002,
  frontendOrigins: (process.env.FRONTEND_ORIGINS || 'http://localhost:5173,http://127.0.0.1:5173')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  webSearch: Object.freeze({
    provider: process.env.WEB_SEARCH_PROVIDER || '',
    apiUrl: process.env.WEB_SEARCH_API_URL || 'https://api.tavily.com/search',
    apiKey: process.env.WEB_SEARCH_API_KEY || '',
  }),
  imageSearch: Object.freeze({
    provider: process.env.IMAGE_SEARCH_PROVIDER || '',
    apiUrl: process.env.IMAGE_SEARCH_API_URL || '',
    apiKey: process.env.IMAGE_SEARCH_API_KEY || '',
  }),
  aiExtraction: Object.freeze({
    provider: process.env.AI_EXTRACTION_PROVIDER || '',
    apiUrl: process.env.AI_EXTRACTION_API_URL || 'https://generativelanguage.googleapis.com/v1beta/models',
    apiKey: process.env.AI_EXTRACTION_API_KEY || '',
    model: process.env.AI_EXTRACTION_MODEL || '',
  }),
  researchTtlSeconds: Number.parseInt(process.env.RESEARCH_TTL_SECONDS || '900', 10),
  maxUploadBytes: Number.parseInt(process.env.MAX_UPLOAD_BYTES || String(8 * 1024 * 1024), 10),
  requestTimeoutMs: Number.parseInt(process.env.REQUEST_TIMEOUT_MS || '12000', 10),
  secondarySourcesJson: process.env.SECONDARY_SOURCES_JSON || '[]',
  researchRateLimitMax: Number.parseInt(process.env.RESEARCH_RATE_LIMIT_MAX || '6', 10),
  researchRateLimitWindowMs: Number.parseInt(process.env.RESEARCH_RATE_LIMIT_WINDOW_MS || '60000', 10),
  maxStoredReports: Number.parseInt(process.env.MAX_STORED_REPORTS || '500', 10),
  // Number of reverse proxies in front of the app (App Runner = 1). Used so rate limiting sees the real client IP.
  trustProxy: Number.parseInt(process.env.TRUST_PROXY || '0', 10),
})
