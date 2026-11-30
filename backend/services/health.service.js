export function getHealthStatus() {
  return {
    status: 'ok',
    service: 'votelens-api',
    timestamp: new Date().toISOString(),
  }
}
