export function messageDetailPath(message: {
  _id: string;
  detailId?: string;
  trackingSource?: 'capture' | 'legacy';
}) {
  const id =
    message.detailId ??
    (message.trackingSource === 'capture'
      ? message._id.split(':')[0]
      : message._id);
  return `/messages/${encodeURIComponent(id)}`;
}

export const messageStatusLabels: Record<string, string> = {
  pending: 'Pending',
  completed: 'Completed',
  sent: 'Sent',
  processing: 'Processing',
  received: 'Received',
  abandon: 'Abandoned',
  defer: 'Deferred',
  deadletter: 'Dead-lettered',
};
