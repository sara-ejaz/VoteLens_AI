import { getResearchSection } from '../services/researchSection.service.js'
export const getLegalHistory = (request, response) => response.json(getResearchSection(request.params.researchId, 'legalHistory'))
