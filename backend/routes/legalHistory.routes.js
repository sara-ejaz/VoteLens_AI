import { Router } from 'express'
import { getLegalHistory } from '../controllers/legalHistory.controller.js'
import { asyncHandler } from '../utils/asyncHandler.js'
const router = Router()
router.get('/research/:researchId/legal-history', asyncHandler(getLegalHistory))
export default router
