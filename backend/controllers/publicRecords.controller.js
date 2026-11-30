import { getResearchSection } from '../services/researchSection.service.js'
export const getPublicRecords = (request, response) => response.json(getResearchSection(request.params.researchId, 'assets'))
