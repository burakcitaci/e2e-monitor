import { useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import {
  CollectionState,
  Page,
  PageHeader,
  PagePagination,
} from '../../components/common/Page';
import { apiClient } from '../../lib/api-client';
import { trackingMessageKeys } from '../../hooks/api/tracking-messages';
import { MessagesTable } from './components/MessagesTable';
import { StatisticsCards } from './components/StatisticsCards';
import { messageStatusLabels } from './message-presentation';

const filters = [
  { key: 'id', label: 'Message or capture ID', max: 256 },
  { key: 'destination', label: 'Destination', max: 260 },
  { key: 'publisher', label: 'Publisher', max: 260 },
] as const;
const ranges = {
  hour: 'Last hour',
  day: 'Last 24 hours',
  week: 'Last 7 days',
  all: 'All time',
};
const brokers = {
  sqs: 'AWS SQS',
  sns: 'AWS SNS',
  'azure-service-bus': 'Azure Service Bus',
};
const statusOptions = Object.entries(messageStatusLabels).filter(
  ([value]) => value !== 'pending',
);
const pageSize = 25;

export function MessagesPage() {
  const [params, setParams] = useSearchParams();
  const query = new URLSearchParams();
  const requestedPage = Number(params.get('page') ?? 1);
  const page =
    Number.isInteger(requestedPage) &&
    requestedPage >= 1 &&
    requestedPage <= 100000
      ? requestedPage
      : 1;
  const range = params.get('range') ?? 'day';
  query.set('limit', String(pageSize));
  query.set('page', String(page));
  query.set(
    'range',
    ['hour', 'day', 'week', 'all'].includes(range) ? range : 'day',
  );
  for (const { key, max } of filters) {
    const value = params.get(key)?.trim().slice(0, max);
    if (value) query.set(key, value);
  }
  for (const [key, options] of [
    ['status', statusOptions],
    ['broker', Object.entries(brokers)],
  ] as const) {
    const value = params.get(key);
    if (value && options.some(([option]) => option === value))
      query.set(key, value);
  }
  const recentRange = query.get('range') === 'day';
  const allTime = query.get('range') === 'all';
  const filtered =
    ['id', 'destination', 'publisher', 'status', 'broker'].some((key) =>
      query.has(key),
    ) ||
    (!recentRange && !allTime);
  const result = useQuery({
    queryKey: [...trackingMessageKeys.lists(), 'summary', query.toString()],
    queryFn: ({ signal }) => apiClient.getMessageSummaries(query, signal),
    refetchInterval: page === 1 ? 3000 : false,
  });
  const data = result.data;
  const filterKey = new URLSearchParams(query);
  filterKey.delete('page');

  return (
    <Page>
      <PageHeader
        title="Tracking Messages"
        description={
          result.dataUpdatedAt
            ? `Updated ${new Date(result.dataUpdatedAt).toLocaleTimeString()}`
            : undefined
        }
        actions={
          data && (
            <Button
              size="sm"
              variant="outline"
              disabled={result.isFetching}
              onClick={() => void result.refetch()}
            >
              Refresh
            </Button>
          )
        }
      />
      <form
        key={filterKey.toString()}
        className="flex flex-wrap items-end gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          const next = new URLSearchParams();
          for (const [key, value] of new FormData(event.currentTarget)) {
            const trimmed = String(value).trim();
            if (trimmed && !(key === 'range' && trimmed === 'day'))
              next.set(key, trimmed);
          }
          setParams(next);
        }}
      >
        {filters.map(({ key, label, max }) => (
          <label key={key} className="min-w-32 flex-1 space-y-1">
            <span className="text-xs font-medium">{label}</span>
            <Input
              name={key}
              defaultValue={query.get(key) ?? ''}
              maxLength={max}
              className="bg-background"
            />
          </label>
        ))}
        {(
          [
            ['range', 'Time range', Object.entries(ranges), 'day'],
            ['broker', 'Broker', Object.entries(brokers), ''],
            ['status', 'Status', statusOptions, ''],
          ] as const
        ).map(([key, label, options, defaultValue]) => (
          <label key={key} className="space-y-1">
            <span className="block text-xs font-medium">{label}</span>
            <select
              className="h-9 rounded-md border bg-background px-2"
              name={key}
              defaultValue={query.get(key) ?? defaultValue}
            >
              {key !== 'range' && <option value="">All</option>}
              {options.map(([value, text]) => (
                <option key={value} value={value}>
                  {text}
                </option>
              ))}
            </select>
          </label>
        ))}
        <Button type="submit" size="sm">
          Apply filters
        </Button>
        {(filtered || allTime) && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setParams({})}
          >
            Clear filters
          </Button>
        )}
      </form>
      <CollectionState
        name="messages"
        loading={result.isPending}
        error={result.error}
        updatedAt={result.dataUpdatedAt}
        empty={data?.counts.total === 0}
        emptyTitle={
          recentRange ? 'No messages in the last 24 hours' : undefined
        }
        filtered={filtered}
        retry={() => void result.refetch()}
      />
      {data && (
        <>
          <StatisticsCards
            stats={{
              ...data.counts,
              azureServiceBus: data.counts['azure-service-bus'],
            }}
          />
          {(data.counts.total > 0 || filtered) && (
            <MessagesTable messages={data.items} />
          )}
          {data.counts.total === 0 && !filtered && recentRange && (
            <Button
              variant="outline"
              onClick={() => setParams({ range: 'all' })}
            >
              Show all time
            </Button>
          )}
          <PagePagination
            page={page}
            size={pageSize}
            total={data.counts.total}
            onChange={(next) => {
              const updated = new URLSearchParams(params);
              if (next === 1) updated.delete('page');
              else updated.set('page', String(next));
              setParams(updated);
            }}
          />
        </>
      )}
    </Page>
  );
}
