const blockedHosts = new Set(['localhost', '127.0.0.1', '::1'])

export function validateSourceUrl(value) {
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' || url.username || url.password || blockedHosts.has(url.hostname.toLowerCase())) return null
    if (/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.)/.test(url.hostname)) return null
    return url.toString()
  } catch {
    return null
  }
}
