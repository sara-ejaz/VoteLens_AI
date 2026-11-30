export function errorHandler(error, _request, response, _next) {
  const multerStatus = error.code === 'LIMIT_FILE_SIZE' ? 413 : error.code?.startsWith('LIMIT_') ? 400 : null
  const status = multerStatus || (Number.isInteger(error.status) && error.status >= 400 && error.status < 600
    ? error.status
    : error.type === 'entity.parse.failed' ? 400 : 500)

  const payload = {
    error: status === 500 ? 'Internal server error' : error.message,
    code: error.name === 'HttpError' ? error.code : multerStatus ? 'UPLOAD_ERROR' : status === 400 && error.type ? 'INVALID_JSON' : 'REQUEST_ERROR',
  }
  if (error.details && status !== 500) payload.details = error.details
  response.status(status).json(payload)
}
