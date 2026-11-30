import { Router } from 'express'
import { getCandidateResearch, researchCandidate } from '../controllers/candidateResearch.controller.js'
import { acceptReferenceImage } from '../controllers/referenceImage.controller.js'
import { uploadReferenceImage } from '../middleware/uploadImage.js'
import { asyncHandler } from '../utils/asyncHandler.js'

import { createRateLimiter } from '../middleware/rateLimit.js'
import { researchLimiter } from '../middleware/researchRateLimit.js'

const router = Router()
const uploadLimiter = createRateLimiter({ windowMs: 60000, max: 10 })

router.post('/research/candidates', researchLimiter, asyncHandler(researchCandidate))
router.post('/research/reference-image', uploadLimiter, uploadReferenceImage.single('photo'), asyncHandler(acceptReferenceImage))
router.get('/research/:researchId', asyncHandler(getCandidateResearch))

export default router
