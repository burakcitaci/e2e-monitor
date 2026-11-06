import React from 'react';
import { useTrackingMessages } from '../../hooks/api';
import { LoadingSpinner } from '../../components/ui/loading-spinner';
import { MessagesTable } from './components/MessagesTable';
import { StatisticsCards } from './components/StatisticsCards';
import { TrackingMessage } from '@e2e-monitor/entities';
import { Page, PageHeader, PageState } from '../../components/common/Page';

export const MessagesPage = () => {
  const {
    data: messages = [],
    isLoading,
    error,
    refetch,
    dataUpdatedAt,
  } = useTrackingMessages();

  const stats = React.useMemo(() => {
    const total = messages.length;

    const sqs = messages.filter((m) => m.emulatorType === 'sqs').length;
    const sns = messages.filter((m) => m.emulatorType === 'sns').length;
    const azureServiceBus = messages.filter(
      (m) => m.emulatorType === 'azure-service-bus',
    ).length;
    return { total, sqs, sns, azureServiceBus };
  }, [messages]);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[200px]">
        <LoadingSpinner />
      </div>
    );
  }

  if (error && !dataUpdatedAt)
    return (
      <Page>
        <PageHeader title="Tracking Messages" />
        <PageState
          title="Could not load messages"
          description={error.message}
          retry={() => void refetch()}
        />
      </Page>
    );
  return (
    <Page>
      <PageHeader title="Tracking Messages" />
      <div className="flex flex-col gap-4 w-full flex-1 min-h-0 min-w-0">
        {error && (
          <PageState
            title="Failed to Load Tracking Messages"
            description={
              (error as Error)?.message?.includes('Failed to fetch')
                ? 'Could not connect to the configured API. Check connectivity and retry.'
                : (error as Error)?.message ||
                  'Failed to load tracking messages'
            }
            retry={() => void refetch()}
          />
        )}

        <StatisticsCards stats={stats} />
        <div className="w-full min-w-0 flex-1 min-h-0">
          <MessagesTable messages={messages as TrackingMessage[]} />
        </div>
      </div>
    </Page>
  );
};
