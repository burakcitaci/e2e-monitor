import { useQuery } from '@tanstack/react-query';
import { Button } from '../../../components/ui/button';
import { apiClient } from '../../../lib/api-client';

const labels = {
  verified: 'Found in broker',
  missing: 'Missing in broker',
  unavailable: 'Broker could not be checked',
};

export function BrokerVerification({
  id,
  name,
  revision,
}: {
  id: string;
  name: string;
  revision?: string;
}) {
  const { data, error, isFetching, refetch } = useQuery({
    queryKey: ['broker-verification', id, revision],
    queryFn: () => apiClient.verifyMessageResource(id),
    enabled: false,
    retry: false,
  });
  return (
    <div className="space-y-1">
      <Button
        type="button"
        size="sm"
        variant="outline"
        aria-label={`Verify ${name} in broker`}
        disabled={isFetching}
        onClick={() => void refetch()}
      >
        {isFetching ? 'Checking…' : 'Verify in broker'}
      </Button>
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error.message}
        </p>
      )}
      {data && (
        <p
          role="status"
          className="whitespace-normal text-xs text-muted-foreground"
        >
          {labels[data.status]} · {new Date(data.checkedAt).toLocaleString()}
          {data.missingSubscriptions.length > 0 && (
            <span className="block">
              Missing subscriptions: {data.missingSubscriptions.join(', ')}
            </span>
          )}
        </p>
      )}
    </div>
  );
}
