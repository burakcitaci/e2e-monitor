import { useLocation, useNavigate } from 'react-router';
import { DataTable } from '../../../components/data-table';
import type { MessageSummary } from '../../../lib/schemas';
import { useMonitorAccess } from '../../../lib/monitor-access';
import { useDeleteTrackingMessage } from '../../../hooks/api/tracking-messages';
import { createColumns } from './Columns';
import { messageDetailPath } from '../message-presentation';

export function MessagesTable({ messages }: { messages: MessageSummary[] }) {
  const navigate = useNavigate();
  const { search } = useLocation();
  const state = { from: `/${search}` };
  const { canManage } = useMonitorAccess();
  const deleteMessage = useDeleteTrackingMessage();

  return (
    <DataTable
      columns={createColumns(state)}
      data={messages}
      paginate={false}
      emptyMessage="No messages match these filters or this page."
      onRowClick={(message) => navigate(messageDetailPath(message), { state })}
      canSelectRow={(message) =>
        canManage && message.trackingSource === 'legacy'
      }
      onDeleteRow={
        canManage
          ? (message) => deleteMessage.mutateAsync(message._id)
          : undefined
      }
    />
  );
}
