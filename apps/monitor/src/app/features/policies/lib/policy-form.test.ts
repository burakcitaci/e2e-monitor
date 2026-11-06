import { describe, expect, it } from 'vitest';
import { emptyPolicyForm, policyFromForm } from './policy-form';
describe('policy form', () => {
  it('preserves namespace and disabled state when editing', () => {
    const result = policyFromForm({
      ...emptyPolicyForm,
      namespace: ' team-a ',
      enabled: false,
    });
    expect(result.namespace).toBe('team-a');
    expect(result.enabled).toBe(false);
  });
});
