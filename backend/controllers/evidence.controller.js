import { getResearchSection } from '../services/researchSection.service.js'
export const getResearchEvidence = (request, response) => response.json(getResearchSection(request.params.researchId, 'sources'))
