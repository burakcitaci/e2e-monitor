import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient, type PolicyEvidenceFilters } from '../../../lib/api-client';
import type { Policy } from '../../../lib/schemas';

export const policyKeys = {
  all: ['policies'] as const,
  list: ['policies', 'list'] as const,
  detail: (
    id: string,
    minutes: number,
    page = 1,
    search = '',
    filters?: PolicyEvidenceFilters,
  ) => ['policies', 'detail', id, minutes, page, search, filters] as const,
  notifications: ['policies', 'notifications'] as const,
};

export function usePolicies() {
  return useQuery({
    queryKey: policyKeys.list,
    queryFn: () => apiClient.getPolicies(),
    refetchInterval: 30_000,
  });
}

export function usePolicyDetail(
  id: string,
  minutes: number,
  page = 1,
  search = '',
  filters?: PolicyEvidenceFilters,
) {
  return useQuery({
    queryKey: policyKeys.detail(id, minutes, page, search, filters),
    queryFn: ({ signal }) =>
      filters
        ? apiClient.getPolicy(id, minutes, page, search, signal, filters)
        : apiClient.getPolicy(id, minutes, page, search, signal),
    enabled: Boolean(id),
    refetchInterval: 30_000,
  });
}

export function usePolicyNotifications() {
  return useQuery({
    queryKey: policyKeys.notifications,
    queryFn: ({ signal }) => apiClient.getPolicyNotifications(signal),
    refetchInterval: 30_000,
  });
}

export function useEvaluatePolicy(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => apiClient.evaluatePolicy(id),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: policyKeys.all }),
  });
}

export function useCreatePolicy() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (
      policy: Omit<Policy, '_id' | 'effectiveFrom' | 'latestEvaluation'>,
    ) => apiClient.createPolicy(policy),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: policyKeys.all }),
  });
}

export function useUpdatePolicy() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, policy }: { id: string; policy: Partial<Policy> }) =>
      apiClient.updatePolicy(id, policy),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: policyKeys.all }),
  });
}

export function useDeletePolicy() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiClient.deletePolicy(id),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: policyKeys.all }),
  });
}
