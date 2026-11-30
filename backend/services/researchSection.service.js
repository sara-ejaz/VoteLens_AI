import { getResearchReport } from './researchStore.service.js'
import { HttpError } from '../utils/httpError.js'

export function getResearchSection(researchId, section) {
  const report = getResearchReport(researchId)
  if (!report) throw new HttpError(404, 'RESEARCH_NOT_FOUND', 'Research report was not found or has expired from temporary memory.')
  return report[section] ?? []
}
