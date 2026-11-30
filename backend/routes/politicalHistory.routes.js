import { Router } from 'express'
import { getPoliticalHistory } from '../controllers/politicalHistory.controller.js'
import { asyncHandler } from '../utils/asyncHandler.js'
const router = Router()
router.get('/research/:researchId/political-history', asyncHandler(getPoliticalHistory))
export default router
