import { getResearchSection } from '../services/researchSection.service.js'
export const getPoliticalHistory = (request, response) => response.json(getResearchSection(request.params.researchId, 'politicalHistory'))
