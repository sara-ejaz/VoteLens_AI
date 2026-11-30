import { randomUUID } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import multer from 'multer'
import { config } from '../config/env.js'
import { HttpError } from '../utils/httpError.js'

export const uploadTempDir = path.join(os.tmpdir(), 'votelens-reference-uploads')
mkdirSync(uploadTempDir, { recursive: true })

const extensions = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' }
const storage = multer.diskStorage({
  destination: (_request, _file, callback) => callback(null, uploadTempDir),
  filename: (_request, file, callback) => callback(null, `${randomUUID()}${extensions[file.mimetype] || '.upload'}`),
})

export const uploadReferenceImage = multer({
  storage,
  limits: { fileSize: Number.isFinite(config.maxUploadBytes) ? config.maxUploadBytes : 8 * 1024 * 1024, files: 1 },
  fileFilter: (_request, file, callback) => {
    if (!extensions[file.mimetype]) return callback(new HttpError(400, 'INVALID_IMAGE_TYPE', 'Only JPEG, PNG, and WEBP reference images are accepted.'))
    callback(null, true)
  },
})
