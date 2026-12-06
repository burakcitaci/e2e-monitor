import { useId, type ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router';
import { Button } from '../ui/button';
import { cn } from '../../lib/utils';

export function Page({
  children,
  contained = false,
}: {
  children: ReactNode;
  contained?: boolean;
}) {
  return (
    <div
      className={cn(
        'relative w-full min-w-0 space-y-6 px-4 py-2 text-sm md:px-6 md:pb-6',
        contained && 'mx-auto max-w-7xl',
      )}
    >
      {children}
    </div>
  );
}

export function PageHeader({
  title,
  description,
  badge,
  actions,
}: {
  title: string;
  description?: ReactNode;
  badge?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-start justify-between pt-4 gap-4">
      <div className="min-w-0 space-y-2">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          {badge}
        </div>
        {description && (
          <p className="break-words text-sm text-muted-foreground [overflow-wrap:anywhere]">
            {description}
          </p>
        )}
      </div>
      {actions}
    </header>
  );
}

export function PageSection({
  title,
  description,
  actions,
  children,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  const titleId = useId();
  return (
    <section
      aria-labelledby={titleId}
      className="min-w-0 space-y-3 rounded-sm border bg-card p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h2 id={titleId} className="text-base font-semibold">
            {title}
          </h2>
          {description && (
            <p className="text-sm text-muted-foreground">{description}</p>
          )}
        </div>
        {actions}
      </div>
      {children}
    </section>
  );
}

export function BackLink({
  to,
  children,
}: {
  to: string;
  children: ReactNode;
}) {
  return (
    <Link
      to={to}
      className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
    >
      <ArrowLeft className="size-4" />
      {children}
    </Link>
  );
}

export function PageState({
  title,
  description,
  retry,
}: {
  title: string;
  description?: string;
  retry?: () => void;
}) {
  return (
    <div
      role={retry ? 'alert' : 'status'}
      className="space-y-3 rounded-sm border bg-card p-4"
    >
      <h2 className="text-base font-semibold">{title}</h2>
      {description && (
        <p className="text-sm text-muted-foreground">{description}</p>
      )}
      {retry && (
        <Button variant="outline" onClick={retry}>
          Retry
        </Button>
      )}
    </div>
  );
}

export function CollectionState({
  name,
  loading,
  error,
  updatedAt,
  empty,
  emptyTitle,
  filtered,
  retry,
}: {
  name: string;
  loading: boolean;
  error: Error | null;
  updatedAt: number;
  empty: boolean;
  emptyTitle?: string;
  filtered?: boolean;
  retry: () => void;
}) {
  if (loading) return <PageState title={`Loading ${name}…`} />;
  if (error)
    return (
      <PageState
        title={
          updatedAt ? `Could not refresh ${name}` : `Could not load ${name}`
        }
        description={
          updatedAt
            ? `Showing data loaded at ${new Date(updatedAt).toLocaleTimeString()}. ${error.message}`
            : error.message
        }
        retry={retry}
      />
    );
  if (empty && !filtered)
    return <PageState title={emptyTitle ?? `No ${name} yet`} />;
  return null;
}

export function PagePagination({
  page,
  size,
  total,
  onChange,
}: {
  page: number;
  size: number;
  total: number;
  onChange: (page: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(total / size));
  if (pages === 1 && page === 1) return null;
  return (
    <nav
      aria-label="Pagination"
      className="flex flex-wrap items-center justify-end gap-2"
    >
      <span className="text-muted-foreground">
        Page {page} of {pages}
      </span>
      <Button
        size="sm"
        variant="outline"
        disabled={page <= 1}
        onClick={() => onChange(page > pages ? pages : page - 1)}
      >
        Previous
      </Button>
      <Button
        size="sm"
        variant="outline"
        disabled={page >= pages}
        onClick={() => onChange(page + 1)}
      >
        Next
      </Button>
    </nav>
  );
}
