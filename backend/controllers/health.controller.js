import { getHealthStatus } from '../services/health.service.js'

export function healthCheck(_request, response) {
  response.status(200).json(getHealthStatus())
}
