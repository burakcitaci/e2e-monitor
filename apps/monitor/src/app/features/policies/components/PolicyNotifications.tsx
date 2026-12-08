import { useState } from 'react';
import { Bell } from 'lucide-react';
import { Link } from 'react-router';
import { policyHistoryRanges } from '@e2e-monitor/entities';
import { Button } from '../../../components/ui/button';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '../../../components/ui/popover';
import { usePolicyNotifications } from '../api/hooks';

const seenStorageKey = 'policy-notifications-seen';

export function PolicyNotifications() {
  const { data = [], isPending, isError, refetch } = usePolicyNotifications();
  const [open, setOpen] = useState(false);
  const [seenAt, setSeenAt] = useState(
    () => sessionStorage.getItem(seenStorageKey) ?? '',
  );
  const unread = data.filter(({ evaluatedAt }) => evaluatedAt > seenAt).length;

  function onOpenChange(visible: boolean) {
    setOpen(visible);
    const newest = data[0]?.evaluatedAt;
    if (newest && newest > seenAt) {
      sessionStorage.setItem(seenStorageKey, newest);
      setSeenAt(newest);
    }
  }

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <Button
          size="icon"
          variant="ghost"
          className="relative"
          aria-label={
            unread
              ? `Policy notifications, ${unread} unread`
              : 'Policy notifications'
          }
        >
          <Bell className="size-4" aria-hidden />
          {unread > 0 && (
            <span
              className="absolute right-2 top-2 size-2 rounded-full bg-primary"
              aria-hidden
            />
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="w-80 max-w-[calc(100vw-2rem)] p-0"
        aria-label="Policy notifications"
      >
        <h2 className="px-4 py-3 text-sm font-medium">Policy notifications</h2>
        {isPending && (
          <p className="px-4 pb-4 text-sm text-muted-foreground">
            Loading notifications…
          </p>
        )}
        {isError && (
          <div
            className="flex items-center justify-between gap-2 px-4 pb-3 text-sm"
            role="alert"
          >
            Could not load notifications.
            <Button size="sm" variant="outline" onClick={() => void refetch()}>
              Retry
            </Button>
          </div>
        )}
        {!isPending && !isError && data.length === 0 && (
          <p className="px-4 pb-4 text-sm text-muted-foreground">
            No policy changes yet.
          </p>
        )}
        {data.length > 0 && (
          <ul className="max-h-80 divide-y overflow-y-auto border-t">
            {data.map(
              ({ policyId, policyName, evaluatedAt, kind, windowMinutes }) => {
                const minutes =
                  policyHistoryRanges.find((range) => range >= windowMinutes) ??
                  43200;
                const params = new URLSearchParams({
                  minutes: String(minutes),
                  at: evaluatedAt,
                  outcome: kind === 'breached' ? 'missed' : 'passed',
                });
                return (
                  <li key={`${policyId}:${evaluatedAt}`}>
                    <Link
                      onClick={() => onOpenChange(false)}
                      className="flex flex-col gap-1 px-4 py-3 text-sm hover:bg-accent focus-visible:bg-accent"
                      to={`/policies/${encodeURIComponent(policyId)}?${params}#policy-evidence`}
                    >
                      <span className="font-medium [overflow-wrap:anywhere]">
                        {policyName}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {kind === 'breached'
                          ? 'Policy breached'
                          : 'Policy recovered'}{' '}
                        · {new Date(evaluatedAt).toLocaleString()}
                      </span>
                    </Link>
                  </li>
                );
              },
            )}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}
