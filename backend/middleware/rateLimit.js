import { HttpError } from '../utils/httpError.js'

// Small fixed-window, per-IP limiter for expensive provider-backed routes.
// In-memory by design: suitable for a single App Runner instance / demo deployment.
// `limiter.withCost(n)` returns middleware that shares the same per-IP budget but consumes n units per request
// (e.g. a comparison runs two research pipelines and costs 2).
export function createRateLimiter({ windowMs, max, maxClients = 10000 }) {
  const hits = new Map()
  const build = (cost) => function rateLimit(request, response, next) {
    const now = Date.now()
    const key = request.ip || request.socket?.remoteAddress || 'unknown'
    let entry = hits.get(key)
    if (!entry || entry.resetAt <= now) {
      if (hits.size >= maxClients) {
        for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k)
        if (hits.size >= maxClients) hits.delete(hits.keys().next().value)
      }
      entry = { count: 0, resetAt: now + windowMs }
      hits.set(key, entry)
    }
    entry.count += cost
    const retryAfter = Math.max(1, Math.ceil((entry.resetAt - now) / 1000))
    response.setHeader('RateLimit-Limit', String(max))
    response.setHeader('RateLimit-Remaining', String(Math.max(0, max - entry.count)))
    if (entry.count > max) {
      response.setHeader('Retry-After', String(retryAfter))
      return next(new HttpError(429, 'RATE_LIMITED', `Too many research requests. Please wait ${retryAfter} seconds and try again.`))
    }
    next()
  }
  const limiter = build(1)
  limiter.withCost = (cost) => build(Number.isInteger(cost) && cost > 0 ? cost : 1)
  return limiter
}
