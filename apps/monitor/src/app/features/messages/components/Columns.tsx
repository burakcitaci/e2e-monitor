import { Link } from 'react-router';
import type { ColumnDef } from '@tanstack/react-table';
import { Badge, type BadgeProps } from '../../../components/ui/badge';
import type { MessageSummary } from '../../../lib/schemas';
import { MessageActions } from './MessageActions';
import {
  messageDetailPath,
  messageStatusLabels,
} from '../message-presentation';

const statusVariants: Record<string, BadgeProps['variant']> = {
  completed: 'success',
  received: 'success',
  sent: 'info',
  processing: 'info',
  abandon: 'warning',
  defer: 'warning',
  deadletter: 'dead-lettered',
};

export const createColumns = (state: {
  from: string;
}): ColumnDef<MessageSummary>[] => [
  {
    id: 'source',
    header: 'Source',
    cell: ({ row }) => <MessageActions message={row.original} />,
  },
  {
    accessorKey: 'messageId',
    header: 'Message ID',
    cell: ({ row: { original: message } }) => (
      <Link
        to={messageDetailPath(message)}
        state={state}
        title={message.messageId ?? message._id}
        className="block max-w-64 truncate font-mono text-xs font-medium text-primary underline-offset-4 hover:underline focus-visible:underline"
      >
        {message.messageId ?? message._id}
      </Link>
    ),
  },
  {
    accessorKey: 'queue',
    header: 'Destination',
    cell: ({ row: { original: message } }) => (
      <div
        className="max-w-48 truncate text-xs"
        title={message.queue ?? undefined}
      >
        {message.queue || '—'}
        {message.namespace && (
          <p className="truncate text-muted-foreground">{message.namespace}</p>
        )}
      </div>
    ),
  },
  {
    accessorKey: 'sentBy',
    header: 'Publisher',
    cell: ({ row }) => row.original.sentBy || 'Not reported',
  },
  {
    id: 'deliveries',
    header: 'Subscriber deliveries',
    cell: ({ row: { original: message } }) =>
      message.subscriberCount === undefined
        ? (message.receivedBy ?? '—')
        : message.subscriberCount === 0
          ? 'No subscriber reports'
          : `${message.completedCount} of ${message.subscriberCount} complete`,
  },
  {
    accessorKey: 'status',
    header: 'Status',
    cell: ({
      row: {
        original: { status },
      },
    }) => (
      <Badge variant={statusVariants[status] ?? 'outline'}>
        {messageStatusLabels[status] ?? status}
      </Badge>
    ),
  },
  {
    accessorKey: 'sentAt',
    header: 'Sent at',
    cell: ({ row }) => (
      <span className="whitespace-nowrap text-xs text-muted-foreground">
        {row.original.sentAt
          ? new Date(row.original.sentAt).toLocaleString()
          : 'Not reported'}
      </span>
    ),
  },
];
