import { PageSection } from '../../../components/common/Page';
import { Badge } from '../../../components/ui/badge';
import { analyzeMessage, formatDuration } from '../lib/analysis';
import { messageTimestamp } from '../lib/presentation';
import { Link } from 'react-router';
import { Button } from '../../../components/ui/button';
import type { PolicyForm } from '../../policies/lib/policy-form';

type Delivery = ReturnType<typeof analyzeMessage>['timings'][number];
type PolicyRoute = Pick<
  PolicyForm,
  'provider' | 'namespace' | 'sourceService' | 'destination'
>;

function SubscriberDelivery({
  delivery,
  policyRoute,
}: {
  delivery: Delivery;
  policyRoute?: PolicyRoute;
}) {
  const durations: [string, number | null][] = [
    ['Delivery', delivery.deliveryMs],
    ['Processing', delivery.processingMs],
    ['End to end', delivery.totalMs],
  ];
  return (
    <article className="space-y-3 rounded-lg border p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="break-all text-sm font-medium">{delivery.service}</h3>
          <p className="break-all text-xs text-muted-foreground">
            {delivery.subscription}
          </p>
        </div>
        <Badge variant={delivery.completionReported ? 'success' : 'info'}>
          {delivery.completionReported ? 'Complete' : 'Receipt observed'}
        </Badge>
      </div>
      <dl className="grid grid-cols-3 gap-3 text-sm">
        {durations.map(([label, value]) => (
          <div key={label}>
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="mt-1 tabular-nums">{formatDuration(value)}</dd>
          </div>
        ))}
      </dl>
      <p className="text-xs text-muted-foreground">
        Received: {messageTimestamp(delivery.receivedAt)}
        <br />
        Completed: {messageTimestamp(delivery.completedAt)}
      </p>
      {policyRoute && delivery.subscription && delivery.service && (
        <Button variant="outline" size="sm" asChild>
          <Link
            to="/policies"
            state={{
              policyRoute: {
                ...policyRoute,
                subscription: delivery.subscription,
                destinationService: delivery.service,
              },
            }}
          >
            Create policy from this delivery
          </Link>
        </Button>
      )}
    </article>
  );
}

export function SubscriberDeliveries({
  deliveries,
  policyRoute,
}: {
  deliveries: Delivery[];
  policyRoute?: PolicyRoute;
}) {
  return (
    <PageSection title="Subscriber deliveries">
      {!deliveries.length ? (
        <p className="text-sm text-muted-foreground">
          No subscriber reports yet.
        </p>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {deliveries.map((delivery) => (
            <SubscriberDelivery
              key={JSON.stringify([delivery.subscription, delivery.service])}
              delivery={delivery}
              policyRoute={policyRoute}
            />
          ))}
        </div>
      )}
    </PageSection>
  );
}
