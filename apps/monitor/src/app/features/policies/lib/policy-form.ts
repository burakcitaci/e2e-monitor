import type { Policy } from '../../../lib/schemas';

export const emptyPolicyForm: {
  name: string;
  namespace: string;
  enabled: boolean;
  provider: 'azure' | 'aws';
  sourceService: string;
  destinationService: string;
  destination: string;
  subscription: string;
  thresholdSeconds: string;
  requiredSuccessPercentage: string;
  evaluationWindowMinutes: string;
  minimumSampleCount: string;
} = {
  name: '',
  namespace: '',
  enabled: true,
  provider: 'azure',
  sourceService: '',
  destinationService: '',
  destination: '',
  subscription: '',
  thresholdSeconds: '1',
  requiredSuccessPercentage: '95',
  evaluationWindowMinutes: '30',
  minimumSampleCount: '1',
};
export type PolicyForm = typeof emptyPolicyForm;

export function policyFromForm(
  form: PolicyForm,
): Omit<Policy, '_id' | 'effectiveFrom' | 'latestEvaluation'> {
  return {
    name: form.name.trim(),
    provider: form.provider,
    namespace: form.namespace.trim(),
    sourceService: form.sourceService.trim(),
    destinationService: form.destinationService.trim(),
    destination: form.destination.trim(),
    subscription: form.subscription.trim(),
    thresholdSeconds: Number(form.thresholdSeconds),
    requiredSuccessPercentage: Number(form.requiredSuccessPercentage),
    evaluationWindowMinutes: Number(form.evaluationWindowMinutes),
    minimumSampleCount: Number(form.minimumSampleCount),
    enabled: form.enabled,
  };
}
