import { config } from '../config/env.js'
import { createRateLimiter } from './rateLimit.js'

const positive = (value, fallback) => Number.isInteger(value) && value > 0 ? value : fallback

// One per-IP budget shared by every route that triggers paid Tavily/Gemini research.
export const researchLimiter = createRateLimiter({
  windowMs: positive(config.researchRateLimitWindowMs, 60000),
  max: positive(config.researchRateLimitMax, 6),
})
