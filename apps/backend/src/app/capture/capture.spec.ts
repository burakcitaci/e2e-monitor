import 'reflect-metadata';
import { describe, expect, it, jest } from '@jest/globals';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ConfigService } from '@nestjs/config';
import { CaptureEventDto } from './capture-event.dto';
import {
  applyCaptureEvent,
  CaptureConflictError,
  captureTrackingRows,
  CaptureState,
} from './capture-state';
import { CaptureController } from './capture.controller';
import { CaptureService } from './capture.service';

const sent: CaptureEventDto = {
  schemaVersion: 1,
  eventId: 'e381f3c6-71de-4b1a-9213-b4dd5aaaf589',
  captureId: '1c0b1ac8-f2c6-422e-9921-3e438801b2d1',
  messageId: 'broker-id',
  namespace: 'localhost',
  destination: 'application-events',
  type: 'sent',
  service: 'financing-api',
  occurredAt: '2026-10-22T19:00:00.000Z',
  body: 'Hello from financing',
};
const received: CaptureEventDto = {
  ...sent,
  eventId: 'a87f183f-81e2-41f6-af79-aea5f77b5f19',
  type: 'received',
  service: 'orders-consumer',
  subscription: 'logging-service',
  occurredAt: '2026-10-22T19:00:00.100Z',
  body: undefined,
};
const completed: CaptureEventDto = {
  ...received,
  eventId: 'e23cabfe-5578-4a7a-a6ce-77a1b4c4a2f7',
  type: 'completed',
  occurredAt: '2026-10-22T19:00:00.200Z',
};

describe('Application capture', () => {
  it('returns at most 200 distinct observed policy routes in encounter order', async () => {
    const state = applyCaptureEvent(
      applyCaptureEvent(undefined, sent),
      received,
    );
    const items = [
      { state: applyCaptureEvent(undefined, received) },
      { state },
      { state },
      ...Array.from({ length: 205 }, (_, index) => ({
        state: { ...state, destination: `destination-${index}` },
      })),
    ];
    const read = jest.fn();
    const close = jest.fn();
    async function* cursor() {
      try {
        for (const item of items) {
          read();
          yield item;
        }
      } finally {
        close();
      }
    }
    const find = jest.fn(cursor);
    const service = new CaptureService({ collection: { find } } as never);

    const routes = await service.observedPolicyRoutes();

    expect(routes).toHaveLength(200);
    expect(routes[0]).toEqual({
      namespace: sent.namespace,
      sourceService: sent.service,
      destination: sent.destination,
      subscription: received.subscription,
      destinationService: received.service,
    });
    expect(routes[1]?.destination).toBe('destination-0');
    expect(routes[199]?.destination).toBe('destination-198');
    expect(read).toHaveBeenCalledTimes(202);
    expect(close).toHaveBeenCalledTimes(1);
    expect(find).toHaveBeenCalledWith(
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
  });

  it('correlates SQS lifecycle reports and renders a queue instead of an Azure subscription path', async () => {
    let state: CaptureState | undefined;
    for (const report of [completed, sent, received]) {
      const event = {
        ...report,
        provider: 'aws' as const,
        destinationType: 'queue' as const,
        namespace: 'arn:aws:sqs:us-east-1:000000000000',
        destination: 'orders',
        ...(report.type === 'sent' ? {} : { subscription: 'orders' }),
      };
      expect(
        await validate(plainToInstance(CaptureEventDto, event), {
          whitelist: true,
          forbidNonWhitelisted: true,
        }),
      ).toHaveLength(0);
      state = applyCaptureEvent(state, event);
    }
    expect(captureTrackingRows('sqs', state!)[0]).toMatchObject({
      emulatorType: 'sqs',
      queue: 'orders',
      disposition: 'complete',
    });
  });
  it('correlates SNS reports by the SNS message ID and preserves each subscribed queue delivery', () => {
    let state: CaptureState | undefined;
    for (const event of [completed, sent, received]) {
      state = applyCaptureEvent(state, {
        ...event,
        provider: 'aws',
        destinationType: 'topic',
        namespace: 'arn:aws:sns:us-east-1:000000000000',
        subscription: event.type === 'sent' ? undefined : 'consumer-queue',
      });
    }
    expect(captureTrackingRows('sns', state!)[0]).toMatchObject({
      emulatorType: 'sns',
      messageId: sent.messageId,
      disposition: 'complete',
      queue: 'application-events/subscriptions/consumer-queue',
    });
  });
  it('rejects mixed-provider reports for an existing capture', () => {
    expect(() =>
      applyCaptureEvent(applyCaptureEvent(undefined, sent), {
        ...received,
        provider: 'aws',
        destinationType: 'queue',
      }),
    ).toThrow('does not match');
  });
  it.each([
    [sent, received, completed],
    [sent, completed, received],
    [received, sent, completed],
    [received, completed, sent],
    [completed, sent, received],
    [completed, received, sent],
  ])(
    'retains the complete message regardless of report order (%p)',
    (...events) => {
      let state: CaptureState | undefined;
      for (const event of events) state = applyCaptureEvent(state, event);
      const rows = captureTrackingRows('id', state!);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        body: 'Hello from financing',
        sentBy: 'financing-api',
        receivedBy: 'orders-consumer',
        status: 'received',
        disposition: 'complete',
        receivedAt: received.occurredAt,
        completedAt: completed.occurredAt,
        queue: 'application-events/subscriptions/logging-service',
      });
    },
  );

  it('keeps retries idempotent and retains the first receipt', () => {
    let state = applyCaptureEvent(undefined, received);
    state = applyCaptureEvent(state, completed);
    state = applyCaptureEvent(state, {
      ...received,
      occurredAt: '2026-10-22T19:00:01.000Z',
    });
    expect(applyCaptureEvent(state, completed)).toEqual(state);
    expect(state.deliveries).toHaveLength(1);
    expect(state.deliveries[0].receivedAt).toBe(received.occurredAt);
  });

  it('does not complete other subscribers when one subscriber completes', () => {
    let state = applyCaptureEvent(undefined, sent);
    state = applyCaptureEvent(state, completed);
    state = applyCaptureEvent(state, {
      ...received,
      subscription: 'analytics-processor',
      service: 'analytics',
    });
    const rows = captureTrackingRows('id', state);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveProperty('disposition', 'complete');
    expect(rows[1]).toHaveProperty('disposition', undefined);
    expect(rows[0]._id).not.toBe(rows[1]._id);
  });

  it('shows a sent message before any subscriber reports', () => {
    expect(
      captureTrackingRows('id', applyCaptureEvent(undefined, sent))[0],
    ).toMatchObject({
      status: 'sent',
      body: sent.body,
      trackingSource: 'capture',
    });
  });

  it('rejects reuse of a capture ID for another broker message', () => {
    expect(() =>
      applyCaptureEvent(applyCaptureEvent(undefined, sent), {
        ...received,
        messageId: 'other',
      }),
    ).toThrow('another broker message');
  });

  it.each([sent, received, completed])(
    'accepts the valid %p report',
    async (event) => {
      expect(
        await validate(plainToInstance(CaptureEventDto, event)),
      ).toHaveLength(0);
    },
  );

  it.each([
    { ...sent, body: undefined },
    { ...received, subscription: undefined },
    { ...completed, occurredAt: 'yesterday' },
    { ...sent, captureId: 'invalid' },
    { ...sent, unexpected: true },
    { ...sent, schemaVersion: 2 },
  ])('rejects malformed reports (%p)', async (event) => {
    expect(
      (
        await validate(plainToInstance(CaptureEventDto, event), {
          whitelist: true,
          forbidNonWhitelisted: true,
        })
      ).length,
    ).toBeGreaterThan(0);
  });

  it('rejects unauthorized reports before writing', async () => {
    const ingest = jest.fn<CaptureService['ingest']>();
    const controller = new CaptureController(
      { ingest } as unknown as CaptureService,
      new ConfigService({ CAPTURE_TOKEN: 'test-secret' }),
    );
    await expect(controller.ingest('Bearer wrong', sent)).rejects.toThrow(
      'Invalid capture token',
    );
    expect(ingest).not.toHaveBeenCalled();
    ingest.mockResolvedValue({ captureId: sent.captureId });
    await expect(
      controller.ingest('Bearer test-secret', sent),
    ).resolves.toMatchObject({ success: true });
  });

  it('maps a capture conflict to the existing HTTP status and message', async () => {
    const ingest = jest
      .fn<CaptureService['ingest']>()
      .mockRejectedValue(
        new CaptureConflictError(
          'Capture ID already belongs to another broker message',
        ),
      );
    const controller = new CaptureController(
      { ingest } as unknown as CaptureService,
      new ConfigService(),
    );

    await expect(
      controller.ingest('Bearer local-capture-token', sent),
    ).rejects.toMatchObject({
      status: 409,
      message: 'Capture ID already belongs to another broker message',
    });
  });
});
