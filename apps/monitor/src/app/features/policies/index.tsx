import React from 'react';
import { PolicyTable } from './components/PolicyTable';
import { CreatePolicySheet } from './components/CreatePolicySheet';
import { useLocation, useNavigate } from 'react-router';
import { toast } from 'sonner';
import {
  CollectionState,
  Page,
  PageHeader,
} from '../../components/common/Page';
import { Button } from '../../components/ui/button';
import { useMonitorAccess } from '../../lib/monitor-access';
import { StatisticsCards } from '../../components/common/StatisticsCards';
import {
  useCreatePolicy,
  useDeletePolicy,
  usePolicies,
  useUpdatePolicy,
} from './api/hooks';
import { emptyPolicyForm, policyFromForm } from './lib/policy-form';
import type { Policy } from '../../lib/schemas';

export default function PoliciesPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { canManage } = useMonitorAccess();
  const route = canManage ? location.state?.policyRoute : undefined;
  const { data, isLoading, error, refetch, dataUpdatedAt } = usePolicies();
  const policies = data ?? [];
  const createPolicy = useCreatePolicy();
  const updatePolicy = useUpdatePolicy();
  const deletePolicy = useDeletePolicy();
  const [createOpen, setCreateOpen] = React.useState(Boolean(route));
  const [editing, setEditing] = React.useState<Policy | null>(null);
  const [form, setForm] = React.useState(() =>
    route
      ? {
          ...emptyPolicyForm,
          ...route,
          name: `${route.destinationService} delivery`,
        }
      : emptyPolicyForm,
  );
  function openNewPolicy() {
    setEditing(null);
    setForm(emptyPolicyForm);
    setCreateOpen(true);
  }
  const statistics = [
    { label: 'Total Policies', value: policies.length },
    {
      label: 'Enabled',
      value: policies.filter((policy) => policy.enabled).length,
    },
    {
      label: 'Passing',
      value: policies.filter(
        (policy) => policy.latestEvaluation?.status === 'pass',
      ).length,
    },
    {
      label: 'Failing',
      value: policies.filter(
        (policy) => policy.latestEvaluation?.status === 'fail',
      ).length,
    },
  ];
  const create = async (event: React.FormEvent) => {
    event.preventDefault();
    try {
      if (editing)
        await updatePolicy.mutateAsync({
          id: editing._id,
          policy: policyFromForm(form),
        });
      else await createPolicy.mutateAsync(policyFromForm(form));
      toast.success('Policy saved. Evaluation pending.');
      setForm(emptyPolicyForm);
      setEditing(null);
      return true;
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : 'Could not save policy',
      );
      return false;
    }
  };
  return (
    <Page>
      <PageHeader
        title="Policies"
        description="Define delivery-time expectations for captured backend messages."
        actions={
          canManage && <Button onClick={openNewPolicy}>Create policy</Button>
        }
      />
      <CollectionState
        name="policies"
        loading={isLoading}
        error={error}
        updatedAt={dataUpdatedAt}
        empty={data?.length === 0}
        retry={() => void refetch()}
      />
      {data && <StatisticsCards items={statistics} />}
      {createOpen && (
        <CreatePolicySheet
          open={createOpen}
          onOpenChange={setCreateOpen}
          form={form}
          setForm={setForm}
          editing={editing !== null}
          pending={createPolicy.isPending || updatePolicy.isPending}
          onSubmit={async (event) => {
            if (await create(event)) setCreateOpen(false);
          }}
        />
      )}
      {policies.length > 0 && (
        <PolicyTable
          onDeleteRow={
            canManage
              ? (policy) => deletePolicy.mutateAsync(policy._id)
              : undefined
          }
          policies={policies}
          onOpen={(id) => navigate(`/policies/${encodeURIComponent(id)}`)}
          onEdit={
            canManage
              ? (policy) => {
                  setEditing(policy);
                  setForm({
                    ...policy,
                    thresholdSeconds: String(policy.thresholdSeconds),
                    requiredSuccessPercentage: String(
                      policy.requiredSuccessPercentage,
                    ),
                    evaluationWindowMinutes: String(
                      policy.evaluationWindowMinutes,
                    ),
                    minimumSampleCount: String(policy.minimumSampleCount),
                  });
                  setCreateOpen(true);
                }
              : undefined
          }
        />
      )}
    </Page>
  );
}
