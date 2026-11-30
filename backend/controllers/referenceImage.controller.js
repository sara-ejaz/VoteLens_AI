import { readFile, unlink } from 'node:fs/promises'
import { HttpError } from '../utils/httpError.js'
import { matchesImageSignature } from '../utils/imageSignature.js'

export async function acceptReferenceImage(request, response) {
  const file = request.file
  if (!file) throw new HttpError(400, 'IMAGE_REQUIRED', 'Attach one image using the photo field.')
  try {
    const contents = await readFile(file.path)
    if (!matchesImageSignature(contents, file.mimetype)) {
      throw new HttpError(400, 'INVALID_IMAGE_CONTENT', 'The uploaded content does not match its declared image type.')
    }
    response.status(202).json({
      status: 'validated_and_discarded',
      message: 'The reference image was validated and deleted. It was not used to identify a person or search candidates.',
    })
  } finally {
    await unlink(file.path).catch(() => {})
  }
}
