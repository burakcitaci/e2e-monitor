import { Link, useNavigate } from 'react-router';
import type { ColumnDef } from '@tanstack/react-table';
import type { PolicyEvidenceOutcome } from '@e2e-monitor/entities';
import type { Policy, PolicyEvaluation } from '../../../lib/schemas';
import { Badge } from '../../../components/ui/badge';
import {
  DataTable,
  DataTableColumnHeader,
} from '../../../components/data-table';
import { PagePagination, PageSection } from '../../../components/common/Page';
import { Button } from '../../../components/ui/button';
import { Input } from '../../../components/ui/input';

type EvidenceMessage = PolicyEvaluation['messages'][number];
const detailPath = (message: EvidenceMessage) =>
  `/messages/${encodeURIComponent(message.detailId)}`;

const evidenceTime = new Intl.DateTimeFormat(undefined, {
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  second: '2-digit',
});

const columns: ColumnDef<EvidenceMessage>[] = [
  {
    accessorKey: 'messageId',
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Message" />
    ),
    cell: ({ row }) => (
      <Link
        className="block max-w-64 truncate font-mono text-xs font-medium text-primary hover:underline"
        to={detailPath(row.original)}
        title={row.original.messageId}
      >
        {row.original.messageId}
      </Link>
    ),
  },
  {
    accessorKey: 'outcome',
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Outcome" />
    ),
    cell: ({ row }) => (
      <Badge
        variant={
          row.original.outcome === 'passed'
            ? 'default'
            : row.original.outcome === 'pending'
              ? 'outline'
              : 'destructive'
        }
      >
        {row.original.outcome === 'missing'
          ? 'No receive report'
          : row.original.outcome}
      </Badge>
    ),
  },
  {
    accessorKey: 'sentAt',
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Sent At" />
    ),
    cell: ({ row }) => (
      <span className="whitespace-nowrap text-muted-foreground">
        {new Date(row.original.sentAt).toLocaleString()}
      </span>
    ),
  },
  {
    accessorKey: 'deadlineAt',
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Expected by" />
    ),
    cell: ({ row }) => (
      <span className="whitespace-nowrap text-muted-foreground">
        {row.original.deadlineAt ? (
          <time
            dateTime={row.original.deadlineAt}
            title={row.original.deadlineAt}
          >
            {evidenceTime.format(new Date(row.original.deadlineAt))}
          </time>
        ) : (
          '—'
        )}
      </span>
    ),
  },
  {
    accessorKey: 'receivedAt',
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Received At" />
    ),
    cell: ({ row }) => (
      <span className="whitespace-nowrap text-muted-foreground">
        {row.original.receivedAt ? (
          <time
            dateTime={row.original.receivedAt}
            title={row.original.receivedAt}
          >
            {evidenceTime.format(new Date(row.original.receivedAt))}
          </time>
        ) : (
          'Not reported'
        )}
      </span>
    ),
  },
  {
    accessorKey: 'latencySeconds',
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Latency" />
    ),
    cell: ({ row }) =>
      row.original.latencySeconds === null
        ? '—'
        : `${row.original.latencySeconds.toFixed(3)}s`,
  },
];

export function PolicyEvidence({
  policy,
  evaluation,
  page,
  onPageChange,
  search,
  onSearch,
  outcome,
  onOutcomeChange,
}: {
  policy: Policy;
  evaluation: PolicyEvaluation;
  page: number;
  onPageChange: (page: number) => void;
  search: string;
  onSearch: (value: string) => void;
  outcome?: PolicyEvidenceOutcome;
  onOutcomeChange: (value?: PolicyEvidenceOutcome) => void;
}) {
  const navigate = useNavigate();
  const { total, late, missing, passed } = evaluation.counts;
  const filters = [
    { value: undefined, label: 'All', count: total },
    { value: 'late', label: 'Late', count: late },
    { value: 'missing', label: 'Missing', count: missing },
    { value: 'missed', label: 'Missed deadline', count: late + missing },
    { value: 'passed', label: 'Passed', count: passed },
  ] as const;
  return (
    <PageSection
      title={`Evidence for ${policy.name}`}
      description={
        <>
          {policy.sourceService} → {policy.destinationService} through{' '}
          {policy.destination}/subscriptions/{policy.subscription}. The policy
          counts a missing receive report after {policy.thresholdSeconds}s as a
          missed deadline.
        </>
      }
    >
      <div
        id="policy-evidence"
        tabIndex={-1}
        role="group"
        aria-label="Evidence outcome"
        className="flex scroll-mt-20 flex-wrap gap-2"
      >
        {filters.map(({ value, label, count }) => (
          <Button
            key={label}
            type="button"
            size="sm"
            variant={outcome === value ? 'secondary' : 'outline'}
            aria-pressed={outcome === value}
            onClick={() => onOutcomeChange(value)}
          >
            {label} <span className="tabular-nums">{count}</span>
          </Button>
        ))}
      </div>
      {evaluation.freshness && (
        <p className="text-xs text-muted-foreground">
          Latest matching send{' '}
          {evaluation.freshness.lastSentAt
            ? new Date(evaluation.freshness.lastSentAt).toLocaleString()
            : 'unreported'}{' '}
          · Latest matching receive{' '}
          {evaluation.freshness.lastReceivedAt
            ? new Date(evaluation.freshness.lastReceivedAt).toLocaleString()
            : 'unreported'}
        </p>
      )}
      {evaluation.evidence && (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            onSearch(
              String(
                new FormData(event.currentTarget).get('search') ?? '',
              ).trim(),
            );
          }}
        >
          <label className="space-y-1">
            <span className="block text-xs">Message ID</span>
            <Input
              key={search}
              name="search"
              defaultValue={search}
              maxLength={256}
            />
          </label>
          <Button type="submit" variant="outline" size="sm">
            Search evidence
          </Button>
          {search && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => onSearch('')}
            >
              Clear
            </Button>
          )}
        </form>
      )}
      <DataTable
        columns={columns}
        data={evaluation.evidence?.items ?? evaluation.messages}
        paginate={!evaluation.evidence}
        emptyMessage={
          search || outcome
            ? 'No evidence matches these filters.'
            : 'No matching messages in this range.'
        }
        searchKey={evaluation.evidence ? undefined : 'messageId'}
        searchPlaceholder="Search messages..."
        onRowClick={(message) => navigate(detailPath(message))}
      />
      {evaluation.evidence && (
        <PagePagination
          page={page}
          size={evaluation.evidence.size}
          total={evaluation.evidence.total}
          onChange={onPageChange}
        />
      )}
    </PageSection>
  );
}
