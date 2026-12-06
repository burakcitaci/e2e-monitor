import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { createHash } from 'crypto';
import { Model, Schema } from 'mongoose';
import type { PolicyDraft } from '@e2e-monitor/entities';
import {
  applyCaptureEvent,
  captureTrackingRows,
  captureTransport,
  type CaptureDelivery,
  type CaptureEvent,
  CaptureState,
} from './capture-state';

const MAX_OBSERVED_POLICY_ROUTES = 200;

type ObservedPolicyRoute = Pick<
  PolicyDraft,
  | 'namespace'
  | 'sourceService'
  | 'destination'
  | 'subscription'
  | 'destinationService'
>;

type CapturedRouteMetadata = {
  state: Pick<CaptureState, 'namespace' | 'destination'> & {
    sent?: { service: string };
    deliveries: Pick<CaptureDelivery, 'service' | 'subscription'>[];
  };
};

export interface CapturedMessage {
  _id: string;
  revision: number;
  state: CaptureState;
  activityAt?: Date;
  createdAt?: Date;
}

export const CapturedMessageSchema = new Schema<CapturedMessage>(
  {
    _id: String,
    revision: { type: Number, required: true },
    state: { type: Schema.Types.Mixed, required: true },
    activityAt: Date,
  },
  { collection: 'CapturedMessages', timestamps: true },
);
CapturedMessageSchema.index({
  'state.namespace': 1,
  'state.destination': 1,
  'state.sent.occurredAt': 1,
});
CapturedMessageSchema.index({ activityAt: -1 });
CapturedMessageSchema.index({ 'state.messageId': 1 });
CapturedMessageSchema.index({ 'state.captureId': 1 });

@Injectable()
export class CaptureService {
  constructor(
    @InjectModel('CapturedMessage', 'MessageTrackingDb')
    private readonly model: Model<CapturedMessage>,
  ) {}

  async ingest(event: CaptureEvent) {
    const { provider, destinationType } = captureTransport(event);
    const id = createHash('sha256')
      .update(
        JSON.stringify([
          ...(provider === 'aws' ? ['aws'] : []),
          destinationType,
          event.namespace,
          event.destination,
          event.captureId,
        ]),
      )
      .digest('hex');
    // Revision compare-and-swap prevents simultaneous sender/subscriber reports
    // from losing updates. Deterministic _id also handles concurrent first reports.
    for (let attempt = 0; attempt < 12; attempt++) {
      const current = await this.model.findById(id).lean().exec();
      const state = applyCaptureEvent(current?.state, event);
      const activityAt = state.sent
        ? new Date(state.sent.occurredAt)
        : (current?.activityAt ??
          current?.createdAt ??
          new Date(event.occurredAt));
      if (!current) {
        try {
          await this.model.create({ _id: id, revision: 0, state, activityAt });
          return { captureId: event.captureId };
        } catch (error) {
          if ((error as { code?: number }).code === 11000) continue;
          throw error;
        }
      }
      const result = await this.model
        .updateOne(
          { _id: id, revision: current.revision },
          { $set: { state, activityAt }, $inc: { revision: 1 } },
        )
        .exec();
      if (result.modifiedCount) return { captureId: event.captureId };
    }
    throw new ServiceUnavailableException(
      'Concurrent capture updates; retry this event',
    );
  }

  async trackingRows() {
    const captures = await this.model.find().lean().exec();
    return captures.flatMap<ReturnType<typeof captureTrackingRows>[number]>(
      (capture) => captureTrackingRows(capture._id, capture.state),
    );
  }

  async observedPolicyRoutes(): Promise<ObservedPolicyRoute[]> {
    const captures = this.model.collection.find<CapturedRouteMetadata>(
      {
        'state.sent': { $exists: true },
        'state.deliveries.0': { $exists: true },
      },
      {
        projection: {
          _id: 0,
          'state.namespace': 1,
          'state.destination': 1,
          'state.sent.service': 1,
          'state.deliveries.subscription': 1,
          'state.deliveries.service': 1,
        },
      },
    );
    const routes = new Map<string, ObservedPolicyRoute>();
    for await (const { state } of captures) {
      if (!state.sent) continue;
      for (const delivery of state.deliveries) {
        const route = {
          namespace: state.namespace,
          sourceService: state.sent.service,
          destination: state.destination,
          subscription: delivery.subscription,
          destinationService: delivery.service,
        };
        routes.set(JSON.stringify(route), route);
        if (routes.size === MAX_OBSERVED_POLICY_ROUTES) {
          return [...routes.values()];
        }
      }
    }
    return [...routes.values()];
  }

  async statesInRange(
    namespace: string,
    destination: string,
    from: Date,
    to: Date,
  ) {
    const items = await this.model
      .find({
        ...(namespace ? { 'state.namespace': namespace } : {}),
        'state.destination': destination,
        $expr: {
          $let: {
            vars: {
              sentAt: {
                $convert: {
                  input: '$state.sent.occurredAt',
                  to: 'date',
                  onError: null,
                  onNull: null,
                },
              },
            },
            in: {
              $and: [{ $gte: ['$$sentAt', from] }, { $lte: ['$$sentAt', to] }],
            },
          },
        },
      })
      .select({ 'state.sent.body': 0, revision: 0, createdAt: 0, updatedAt: 0 })
      .lean()
      .exec();
    return items.map((item) => ({ id: String(item._id), state: item.state }));
  }

  async detail(id: string) {
    const capture = await this.model.findById(id).lean().exec();
    if (!capture) return null;
    const rows = captureTrackingRows(id, capture.state);
    return {
      ...rows[0],
      _id: id,
      queue: capture.state.destination,
      deliveries: capture.state.deliveries,
    };
  }
}
