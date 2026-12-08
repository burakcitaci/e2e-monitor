import { PolicyNotificationsService } from './policy-notifications.service';
import type {
  PolicyNotification,
  PolicyNotificationState,
} from './policy.schema';

const at = (second: number) => new Date(Date.UTC(2026, 11, 8, 10, 0, second));

function store() {
  let state: PolicyNotificationState | undefined;
  const events: PolicyNotification[] = [];
  const updateOne = jest.fn((_filter, update) => {
    state = update.$set.notificationState;
    events.push(...(update.$push?.notifications.$each ?? []));
    return { exec: async () => ({ matchedCount: 1 }) };
  });
  const findOne = jest.fn(() => ({
    select: () => ({
      lean: () => ({ exec: async () => ({ notificationState: state }) }),
    }),
  }));
  return {
    service: new PolicyNotificationsService({ findOne, updateOne } as never),
    updateOne,
    findOne,
    events,
  };
}

describe('Policy notifications', () => {
  const policy = {
    _id: 'policy',
    updatedAt: at(0),
    evaluationWindowMinutes: 30,
  };

  it('records each breach and recovery once and ignores inconclusive or older results', async () => {
    const { service, events, findOne, updateOne } = store();
    await service.record(policy, 'pass', at(1));
    await service.record(policy, 'fail', at(2));
    await service.record(policy, 'fail', at(3));
    await service.record(policy, 'no_data', at(4));
    await service.record(policy, 'insufficient_data', at(4));
    await service.record(policy, 'pass', at(1));
    await service.record(policy, 'pass', at(5));
    await service.record(policy, 'pass', at(5));
    await service.record(policy, 'fail', at(6));

    expect(events.map(({ kind, evaluatedAt }) => [kind, evaluatedAt])).toEqual([
      ['breached', at(2)],
      ['recovered', at(5)],
      ['breached', at(6)],
    ]);
    expect(findOne.mock.calls[0]).toEqual([
      { _id: 'policy', updatedAt: at(0) },
    ]);
    expect(updateOne).toHaveBeenNthCalledWith(
      2,
      expect.anything(),
      expect.anything(),
      { timestamps: false },
    );
  });

  it('restarts its baseline after a rule edit and retries a concurrent write', async () => {
    const { service, events, updateOne } = store();
    await service.record(policy, 'fail', at(1));
    const edited = { ...policy, updatedAt: at(2) };
    await service.record(edited, 'pass', at(3));
    updateOne.mockReturnValueOnce({ exec: async () => ({ matchedCount: 0 }) });
    await service.record(edited, 'fail', at(4));

    expect(events.map(({ kind, evaluatedAt }) => [kind, evaluatedAt])).toEqual([
      ['breached', at(1)],
      ['breached', at(4)],
    ]);
    expect(updateOne).toHaveBeenCalledTimes(4);
  });
});
