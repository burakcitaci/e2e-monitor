import type { PipelineStage } from 'mongoose';
import type { MessageSummaryQuery } from './dto/message-summary.dto';
import type { EmulatorType } from './message.schema';

const ranges = { hour: 3_600_000, day: 86_400_000, week: 604_800_000 };
export const capturedMessagesCollection = 'CapturedMessages';

export type MessageSummaryResult = {
  items: {
    _id: string;
    messageId?: string;
    emulatorType: EmulatorType;
    status: string;
  }[];
  counts: { _id: EmulatorType; count: number }[];
};

export function messageSummaryPipeline(
  query: MessageSummaryQuery,
  now = new Date(),
): PipelineStage[] {
  const from =
    query.range && query.range !== 'all'
      ? new Date(now.getTime() - ranges[query.range])
      : undefined;
  const filters = {
    ...(query.id && {
      $or: ['_id', 'messageId', 'captureId'].map((key) => ({
        [key]: query.id,
      })),
    }),
    ...(query.destination && { queue: query.destination }),
    ...(query.publisher && { sentBy: query.publisher }),
    ...(query.broker && { emulatorType: query.broker }),
    ...(query.status && { status: query.status }),
  };
  const sentAt = {
    $convert: {
      input: '$state.sent.occurredAt',
      to: 'date',
      onError: null,
      onNull: null,
    },
  };
  const legacyActivity = { $ifNull: [sentAt, '$createdAt'] };
  const deliveries = { $ifNull: ['$state.deliveries', []] };
  const captureFilters = {
    ...(query.destination && { 'state.destination': query.destination }),
    ...(query.publisher && { 'state.sent.service': query.publisher }),
    ...(query.id && {
      $or: [
        { _id: query.id },
        { 'state.messageId': query.id },
        { 'state.captureId': query.id },
      ],
    }),
  };

  return [
    ...(from ? [{ $match: { sentAt: { $gte: from } } }] : []),
    {
      $project: {
        _id: { $toString: '$_id' },
        messageId: 1,
        queue: 1,
        sentBy: 1,
        receivedBy: 1,
        sentAt: 1,
        activityAt: '$sentAt',
        trackingSource: { $literal: 'legacy' },
        emulatorType: { $ifNull: ['$emulatorType', 'azure-service-bus'] },
        status: {
          $cond: [
            { $eq: ['$disposition', 'complete'] },
            'completed',
            {
              $ifNull: ['$disposition', { $ifNull: ['$status', 'processing'] }],
            },
          ],
        },
      },
    },
    { $match: filters },
    {
      $unionWith: {
        coll: capturedMessagesCollection,
        pipeline: [
          { $match: captureFilters },
          ...(from
            ? [
                {
                  $match: {
                    $or: [
                      { activityAt: { $gte: from } },
                      {
                        activityAt: { $exists: false },
                        $expr: { $gte: [legacyActivity, from] },
                      },
                    ],
                  },
                },
              ]
            : []),
          {
            $project: {
              _id: 1,
              messageId: '$state.messageId',
              captureId: '$state.captureId',
              namespace: '$state.namespace',
              queue: '$state.destination',
              sentBy: '$state.sent.service',
              sentAt,
              activityAt: { $ifNull: ['$activityAt', legacyActivity] },
              trackingSource: { $literal: 'capture' },
              emulatorType: {
                $cond: [
                  { $eq: ['$state.provider', 'aws'] },
                  {
                    $cond: [
                      { $eq: ['$state.destinationType', 'topic'] },
                      'sns',
                      'sqs',
                    ],
                  },
                  'azure-service-bus',
                ],
              },
              subscriberCount: { $size: deliveries },
              completedCount: {
                $size: {
                  $filter: {
                    input: deliveries,
                    as: 'delivery',
                    cond: {
                      $ne: [
                        { $ifNull: ['$$delivery.completedAt', null] },
                        null,
                      ],
                    },
                  },
                },
              },
            },
          },
          {
            $set: {
              status: {
                $switch: {
                  branches: [
                    { case: { $eq: ['$subscriberCount', 0] }, then: 'sent' },
                    {
                      case: { $eq: ['$subscriberCount', '$completedCount'] },
                      then: 'completed',
                    },
                  ],
                  default: 'received',
                },
              },
            },
          },
          { $match: filters },
        ],
      },
    },
    {
      $facet: {
        items: [
          { $sort: { activityAt: -1, _id: -1 } },
          { $skip: (query.page - 1) * query.limit },
          { $limit: query.limit },
          { $unset: 'activityAt' },
        ],
        counts: [{ $group: { _id: '$emulatorType', count: { $sum: 1 } } }],
      },
    },
  ];
}
