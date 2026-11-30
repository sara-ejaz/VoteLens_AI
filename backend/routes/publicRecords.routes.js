import { Router } from 'express'
import { getPublicRecords } from '../controllers/publicRecords.controller.js'
import { asyncHandler } from '../utils/asyncHandler.js'
const router = Router()
router.get('/research/:researchId/public-records', asyncHandler(getPublicRecords))
export default router
