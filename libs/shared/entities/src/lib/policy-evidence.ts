export const policyEvidenceOutcomes = [
  'late',
  'missing',
  'missed',
  'passed',
] as const;
export type PolicyEvidenceOutcome = (typeof policyEvidenceOutcomes)[number];

export const policyHistoryRanges = [
  15, 30, 60, 240, 1440, 10080, 43200,
] as const;
