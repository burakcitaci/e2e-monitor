import { EvaluatorService } from './evaluator.service';

describe('historical policy analysis', () => {
  it('filters evidence before pagination and excludes receipts after the anchored window', async () => {
    const sentAt = '2026-12-08T09:59:54.000Z';
    const at = '2026-12-08T10:00:00.000Z';
    const capture = {
      statesInRange: jest.fn().mockResolvedValue(
        [
          ['late', '2026-12-08T09:59:56.000Z'],
          ['missing', '2026-12-08T10:00:05.000Z'],
          ['passed', sentAt],
        ].map(([id, receivedAt]) => ({
          id,
          state: {
            namespace: 'local',
            destination: 'events',
            messageId: id,
            sent: { service: 'sender', occurredAt: sentAt },
            deliveries: [
              { subscription: 'sub', service: 'receiver', receivedAt },
            ],
          },
        })),
      ),
    };
    const service = new EvaluatorService(
      {} as never,
      {} as never,
      capture as never,
      {} as never,
    );
    const result = await service.analyzeRange(
      {
        _id: 'policy',
        namespace: 'local',
        destination: 'events',
        sourceService: 'sender',
        destinationService: 'receiver',
        subscription: 'sub',
        thresholdSeconds: 1,
        requiredSuccessPercentage: 95,
        minimumSampleCount: 1,
        evaluationWindowMinutes: 30,
        effectiveFrom: new Date(0),
        enabled: true,
      },
      30,
      { evidencePage: 1, outcome: 'missed', at },
    );

    expect(result.to).toBe(at);
    expect(result.counts).toMatchObject({ late: 1, missing: 1, passed: 1 });
    expect(result.evidence?.total).toBe(2);
    expect(result.evidence?.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          detailId: 'late',
          deadlineAt: '2026-12-08T09:59:55.000Z',
          outcome: 'late',
        }),
        expect.objectContaining({
          detailId: 'missing',
          receivedAt: undefined,
          outcome: 'missing',
        }),
      ]),
    );
    expect(capture.statesInRange.mock.calls[0]?.[3]).toEqual(new Date(at));
  });

  it('uses the requested range independently of the live window and creation time without persisting an evaluation', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-10-24T12:00:00Z'));
    try {
      const capture = {
        statesInRange: jest.fn().mockResolvedValue([
          {
            id: 'old-message',
            state: {
              namespace: 'local',
              destination: 'events',
              messageId: 'message',
              sent: { service: 'sender', occurredAt: '2026-10-24T10:00:00Z' },
              deliveries: [
                {
                  subscription: 'sub',
                  service: 'receiver',
                  receivedAt: '2026-10-24T10:00:00.500Z',
                },
              ],
            },
          },
        ]),
      };
      const evaluations = { create: jest.fn() };
      const service = new EvaluatorService(
        {} as never,
        evaluations as never,
        capture as never,
        {} as never,
      );
      const result = await service.analyzeRange(
        {
          _id: 'policy',
          name: 'Policy',
          namespace: 'local',
          destination: 'events',
          sourceService: 'sender',
          destinationService: 'receiver',
          subscription: 'sub',
          thresholdSeconds: 1,
          requiredSuccessPercentage: 95,
          minimumSampleCount: 1,
          evaluationWindowMinutes: 30,
          effectiveFrom: new Date('2026-10-24T11:00:00Z'),
          enabled: true,
        },
        240,
      );
      expect(result.from).toBe('2026-10-24T08:00:00.000Z');
      expect(result.counts.passed).toBe(1);
      expect(evaluations.create).not.toHaveBeenCalled();
      expect(capture.statesInRange).toHaveBeenCalledWith(
        'local',
        'events',
        new Date(result.from),
        new Date(result.to),
      );
    } finally {
      jest.useRealTimers();
    }
  });
});
