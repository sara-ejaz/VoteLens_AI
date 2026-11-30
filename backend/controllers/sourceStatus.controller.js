import { getSourceRegistryStatus } from '../config/sourceRegistry.js'
import { getProviderStatus } from '../services/providerStatus.service.js'

export function getSourceStatus(_request, response) {
  response.json({ providers: getProviderStatus(), registry: getSourceRegistryStatus() })
}

export function getProviderHealth(_request, response) {
  response.json({ providers: getProviderStatus() })
}
