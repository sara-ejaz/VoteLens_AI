export const legalStatuses = Object.freeze([
  'Allegation', 'Under Investigation', 'Charged', 'Pending', 'Convicted', 'Acquitted', 'Dismissed', 'Appealed', 'Overturned', 'Unable to Verify',
])

export function createLegalRecord(input) {
  return {
    caseTitle: input.caseTitle || null,
    caseNumber: input.caseNumber || null,
    court: input.court || null,
    filingDate: input.filingDate || null,
    caseType: input.caseType || null,
    currentStatus: legalStatuses.includes(input.currentStatus) ? input.currentStatus : 'Unable to Verify',
    courtDecision: input.courtDecision || null,
    sourceUrl: input.sourceUrl || null,
    lastVerifiedAt: input.lastVerifiedAt || null,
    allegationIsProvenFact: false,
  }
}
