import { Router } from 'express'
import { getPoliticalFocus } from '../controllers/politicalFocus.controller.js'
import { asyncHandler } from '../utils/asyncHandler.js'
const router = Router()
router.get('/research/:researchId/political-focus', asyncHandler(getPoliticalFocus))
export default router
