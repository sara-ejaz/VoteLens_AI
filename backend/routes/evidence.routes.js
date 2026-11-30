import { Router } from 'express'
import { getResearchEvidence } from '../controllers/evidence.controller.js'
import { asyncHandler } from '../utils/asyncHandler.js'
const router = Router()
router.get('/research/:researchId/evidence', asyncHandler(getResearchEvidence))
export default router
