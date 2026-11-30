import cors from 'cors'
import express from 'express'
import { config } from './config/env.js'
import { errorHandler } from './middleware/errorHandler.js'
import { notFound } from './middleware/notFound.js'
import healthRoutes from './routes/health.routes.js'
import candidateResearchRoutes from './routes/candidateResearch.routes.js'
import comparisonRoutes from './routes/comparison.routes.js'
import legalHistoryRoutes from './routes/legalHistory.routes.js'
import politicalHistoryRoutes from './routes/politicalHistory.routes.js'
import politicalFocusRoutes from './routes/politicalFocus.routes.js'
import publicRecordsRoutes from './routes/publicRecords.routes.js'
import evidenceRoutes from './routes/evidence.routes.js'
import sourceStatusRoutes from './routes/sourceStatus.routes.js'

const app = express()

app.disable('x-powered-by')
if (Number.isInteger(config.trustProxy) && config.trustProxy > 0) app.set('trust proxy', config.trustProxy)
app.use((_request, response, next) => {
  response.setHeader('X-Content-Type-Options', 'nosniff')
  response.setHeader('Referrer-Policy', 'no-referrer')
  response.setHeader('X-Frame-Options', 'DENY')
  next()
})
app.get('/', (_request, response) => response.json({ service: 'votelens-api', health: '/api/health' }))
app.use(cors({ origin: config.frontendOrigins }))
app.use(express.json({ limit: '1mb' }))
app.use('/api', healthRoutes)
app.use('/api', comparisonRoutes)
app.use('/api', candidateResearchRoutes)
app.use('/api', legalHistoryRoutes)
app.use('/api', politicalHistoryRoutes)
app.use('/api', politicalFocusRoutes)
app.use('/api', publicRecordsRoutes)
app.use('/api', evidenceRoutes)
app.use('/api', sourceStatusRoutes)
app.use(notFound)
app.use(errorHandler)

export default app
