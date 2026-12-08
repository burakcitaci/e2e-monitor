import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Policy, type PolicyNotification } from './policy.schema';

const MAX_FEED_ITEMS = 30;
const MAX_RECORD_ATTEMPTS = 4;

@Injectable()
export class PolicyNotificationsService {
  constructor(
    @InjectModel(Policy.name, 'MessageTrackingDb')
    private readonly policies: Model<Policy>,
  ) {}

  async record(
    policy: Pick<Policy, 'updatedAt' | 'evaluationWindowMinutes'> & {
      _id: unknown;
    },
    status: string,
    evaluatedAt: Date,
  ) {
    if (status !== 'pass' && status !== 'fail') return;
    const policyUpdatedAt = policy.updatedAt?.toISOString() ?? null;
    const revision = {
      _id: String(policy._id),
      updatedAt: policy.updatedAt ?? null,
    };

    for (let attempt = 0; attempt < MAX_RECORD_ATTEMPTS; attempt++) {
      const current = await this.policies
        .findOne(revision)
        .select({ notificationState: 1 })
        .lean()
        .exec();
      if (!current) return;

      const state = current.notificationState;
      const previous =
        state?.policyUpdatedAt === policyUpdatedAt ? state : undefined;
      if (previous && previous.evaluatedAt >= evaluatedAt) return;
      const kind =
        status === 'fail' && previous?.status !== 'fail'
          ? 'breached'
          : status === 'pass' && previous?.status === 'fail'
            ? 'recovered'
            : undefined;
      const event = kind && {
        kind,
        evaluatedAt,
        windowMinutes: policy.evaluationWindowMinutes,
      };

      const write = await this.policies
        .updateOne(
          {
            ...revision,
            'notificationState.evaluatedAt': state?.evaluatedAt ?? null,
          },
          {
            $set: {
              notificationState: { policyUpdatedAt, status, evaluatedAt },
              ...(event ? { lastNotificationAt: evaluatedAt } : {}),
            },
            ...(event
              ? {
                  $push: {
                    notifications: { $each: [event], $slice: -MAX_FEED_ITEMS },
                  },
                }
              : {}),
          },
          { timestamps: false },
        )
        .exec();
      if (write.matchedCount) return;
    }
    throw new Error('Concurrent policy notification updates');
  }

  async list() {
    return this.policies
      .aggregate<PolicyNotification & { policyId: string; policyName: string }>(
        [
          { $match: { lastNotificationAt: { $exists: true } } },
          { $sort: { lastNotificationAt: -1, _id: 1 } },
          { $limit: MAX_FEED_ITEMS },
          { $project: { name: 1, notifications: 1 } },
          { $unwind: '$notifications' },
          { $sort: { 'notifications.evaluatedAt': -1, _id: 1 } },
          { $limit: MAX_FEED_ITEMS },
          {
            $project: {
              _id: 0,
              policyId: { $toString: '$_id' },
              policyName: '$name',
              kind: '$notifications.kind',
              evaluatedAt: '$notifications.evaluatedAt',
              windowMinutes: '$notifications.windowMinutes',
            },
          },
        ],
      )
      .exec();
  }
}
