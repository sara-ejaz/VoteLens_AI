import { Router } from 'express'
import { getProviderHealth, getSourceStatus } from '../controllers/sourceStatus.controller.js'
const router = Router()
router.get('/sources/status', getSourceStatus)
router.get('/providers/status', getProviderHealth)
export default router
