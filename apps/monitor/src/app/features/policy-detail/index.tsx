import React from 'react';
import { Clock3 } from 'lucide-react';
import { useLocation, useParams, useSearchParams } from 'react-router';
import {
  policyEvidenceOutcomes,
  policyHistoryRanges,
} from '@e2e-monitor/entities';
import { PolicyEvidence } from './components/PolicyEvidence';
import { PolicyLatencyChart } from './components/PolicyLatencyChart';
import { DetailPage, DetailStat } from '../../components/common/DetailPage';
import { BackLink, PageHeader, PageState } from '../../components/common/Page';
import { useEvaluatePolicy, usePolicyDetail } from '../policies/api/hooks';
import { useMonitorAccess } from '../../lib/monitor-access';
import { Button } from '../../components/ui/button';
import { PolicyStatusBadge } from '../policies/components/PolicyStatusBadge';
import { PolicyHistoryControls } from './components/PolicyHistoryControls';
import { policyTimeRangeLabel } from './lib/time-ranges';
import { PolicyTestCard } from './components/PolicyTestCard';

export default function PolicyDetail() {
  const { id = '' } = useParams();
  const { hash } = useLocation();
  const [params, setParams] = useSearchParams();
  const minutes =
    policyHistoryRanges.find(
      (range) => range === Number(params.get('minutes')),
    ) ?? 30;
  const requestedPage = Number(params.get('page'));
  const page =
    Number.isInteger(requestedPage) &&
    requestedPage >= 1 &&
    requestedPage <= 100000
      ? requestedPage
      : 1;
  const search = params.get('search')?.trim().slice(0, 256) ?? '';
  const outcome = policyEvidenceOutcomes.find(
    (value) => value === params.get('outcome'),
  );
  const timestamp = Date.parse(params.get('at') ?? '');
  const at = Number.isFinite(timestamp)
    ? new Date(timestamp).toISOString()
    : undefined;
  const filters = outcome || at ? { outcome, at } : undefined;
  const { canManage } = useMonitorAccess();
  const evaluate = useEvaluatePolicy(id);
  const {
    data: detail,
    error,
    refetch,
    isFetching,
  } = usePolicyDetail(id, minutes, page, search, filters);

  const hasEvidence = Boolean(detail?.analysis);
  React.useEffect(() => {
    if (hasEvidence && hash === '#policy-evidence') {
      document.getElementById('policy-evidence')?.focus();
    }
  }, [hasEvidence, hash, id]);

  function updateParams(values: Record<string, string | number | undefined>) {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(values)) {
      if (value) next.set(key, String(value));
      else next.delete(key);
    }
    setParams(next);
  }

  if (!detail) {
    return (
      <DetailPage>
        <BackLink to="/policies">Back to policies</BackLink>
        <PageState
          title={error ? 'Could not load policy' : 'Loading policy monitor…'}
          description={error?.message}
          retry={error ? () => void refetch() : undefined}
        />
      </DetailPage>
    );
  }

  const { policy, latestEvaluation, analysis } = detail;
  const stats = analysis
    ? [
        [
          'Success rate',
          analysis.successPercentage === null
            ? '—'
            : `${analysis.successPercentage.toFixed(1)}%`,
        ],
        [
          'p95 latency',
          analysis.p95Seconds === null
            ? '—'
            : `${analysis.p95Seconds.toFixed(3)}s`,
        ],
        ['Evaluated messages', String(analysis.counts.eligible)],
        ['Selected range', policyTimeRangeLabel(minutes)],
      ]
    : [];
  return (
    <DetailPage>
      <BackLink to="/policies">Back to policies</BackLink>
      <PageHeader
        title={policy.name}
        description={
          <>
            {policy.sourceService} → {policy.destinationService} ·{' '}
            {policy.provider.toUpperCase()} · {policy.destination}
            /subscriptions/{policy.subscription}
          </>
        }
        badge={
          latestEvaluation && (
            <PolicyStatusBadge status={latestEvaluation.status} detail />
          )
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <p className="flex items-center gap-2 text-xs text-muted-foreground">
              <Clock3 className="size-4" />{' '}
              {latestEvaluation
                ? `Last evaluated ${new Date(latestEvaluation.evaluatedAt).toLocaleTimeString()}`
                : 'Waiting for the next evaluation'}
            </p>
            {canManage && (
              <Button
                size="sm"
                variant="outline"
                disabled={evaluate.isPending}
                onClick={() => evaluate.mutate()}
              >
                {evaluate.isPending ? 'Evaluating…' : 'Evaluate now'}
              </Button>
            )}
          </div>
        }
      />
      {error && (
        <p role="alert" className="text-sm text-destructive">
          Refresh failed: {error.message}
        </p>
      )}
      {evaluate.error && (
        <PageState
          title="Could not evaluate policy"
          description={evaluate.error.message}
          retry={() => evaluate.mutate()}
        />
      )}
      <PolicyHistoryControls
        minutes={minutes}
        onMinutesChange={(value) =>
          updateParams({ minutes: value, page: undefined })
        }
        pending={isFetching}
        onRefresh={() => void refetch()}
        windowMinutes={policy.evaluationWindowMinutes}
        analysis={analysis}
      />
      {at && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          Evidence window ending {new Date(at).toLocaleString()}
          <Button
            size="sm"
            variant="outline"
            onClick={() => updateParams({ at: undefined, page: undefined })}
          >
            Return to live range
          </Button>
        </div>
      )}
      {analysis ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {stats.map(([label, value]) => (
              <DetailStat key={label} label={label} value={value} />
            ))}
          </div>
          <PolicyLatencyChart
            evaluation={analysis}
            from={analysis.from}
            to={analysis.to}
          />
          <PolicyTestCard policy={policy} />
          <PolicyEvidence
            policy={policy}
            evaluation={analysis}
            page={page}
            onPageChange={(value) =>
              updateParams({ page: value === 1 ? undefined : value })
            }
            search={search}
            onSearch={(value) =>
              updateParams({ search: value, page: undefined })
            }
            outcome={outcome}
            onOutcomeChange={(value) =>
              updateParams({ outcome: value, page: undefined })
            }
          />
        </>
      ) : (
        <section className="rounded-sm border border-dashed p-6 text-center text-sm text-muted-foreground">
          The automatic evaluator has not produced a snapshot yet. This page
          refreshes every 30 seconds.
        </section>
      )}
    </DetailPage>
  );
}
