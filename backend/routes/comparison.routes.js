import { Router } from 'express'
import { createComparisonController } from '../controllers/comparison.controller.js'
import { researchLimiter } from '../middleware/researchRateLimit.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { validateComparisonRequest } from '../utils/requestValidation.js'

// A comparison runs two full research pipelines, so it consumes 2 units of the shared research budget.
export const COMPARISON_RATE_LIMIT_COST = 2

export function createComparisonRouter({ limiter = researchLimiter.withCost(COMPARISON_RATE_LIMIT_COST), ...controllerOptions } = {}) {
  const router = Router()
  // Cheap validation runs first so malformed requests do not consume the paid-research budget.
  const validate = (request, _response, next) => {
    request.comparison = validateComparisonRequest(request.body)
    next()
  }
  router.post('/research/compare', validate, limiter, asyncHandler(createComparisonController(controllerOptions)))
  return router
}

export default createComparisonRouter()
