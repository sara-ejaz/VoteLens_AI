import { getResearchSection } from '../services/researchSection.service.js'
export const getPoliticalFocus = (request, response) => response.json(getResearchSection(request.params.researchId, 'politicalFocus'))
