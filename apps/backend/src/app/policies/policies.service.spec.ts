import { PoliciesService } from './policies.service';

const policy = {
  name: 'Policy',
  provider: 'azure' as const,
  sourceService: 'A',
  destinationService: 'B',
  destination: 'events',
  subscription: 'sub',
  thresholdSeconds: 1,
};

const query = <T>(value: T) => ({ lean: () => ({ exec: async () => value }) });

describe('PoliciesService serialization', () => {
  it('reports a persisted policy as pending without evaluating in the create request', async () => {
    const model = {
      find: () => query([]),
      create: jest.fn().mockResolvedValue({
        toObject: () => ({ ...policy, _id: 'new', identity: 'private' }),
      }),
    };
    const evaluator = {
      evaluateOne: jest
        .fn()
        .mockRejectedValue(new Error('evaluation unavailable')),
    };
    const service = new PoliciesService(model as never, evaluator as never);
    await expect(service.create(policy)).resolves.toEqual({
      ...policy,
      _id: 'new',
      evaluationStatus: 'pending',
    });
    expect(evaluator.evaluateOne).not.toHaveBeenCalled();
  });
  it('normalizes MongoDB policy IDs to API strings', async () => {
    const mongoId = { toString: () => 'policy-id' };
    const exec = jest
      .fn()
      .mockResolvedValue([{ _id: mongoId, name: 'Policy' }]);
    const model = {
      find: () => ({
        sort: () => ({ lean: () => ({ exec }) }),
      }),
    };
    const evaluator = {
      latest: jest.fn().mockResolvedValue(new Map()),
    };
    const service = new PoliciesService(model as never, evaluator as never);

    await expect(service.list()).resolves.toEqual([
      { _id: 'policy-id', name: 'Policy', latestEvaluation: undefined },
    ]);
  });

  it('rejects a policy with the same delivery contract', async () => {
    const model = {
      find: () => query([{ ...policy, sourceService: '  a', _id: 'old' }]),
      create: jest.fn(),
    };
    const service = new PoliciesService(model as never, {} as never);

    await expect(
      service.create({
        ...policy,
        name: 'Duplicate',
        namespace: '',
      }),
    ).rejects.toMatchObject({ status: 409 });
    expect(model.create).not.toHaveBeenCalled();
  });

  it('creates distinct keys for routes that collided under the legacy encoding', async () => {
    const first = { ...policy, sourceService: 'a|b', destinationService: 'c' };
    const second = { ...policy, sourceService: 'a', destinationService: 'b|c' };
    const model = {
      find: jest
        .fn()
        .mockReturnValueOnce(query([]))
        .mockReturnValueOnce(query([first])),
      create: jest.fn((record) => ({
        toObject: () => ({ ...record, _id: 'new' }),
      })),
    };
    const service = new PoliciesService(model as never, {} as never);

    await service.create(first);
    await service.create(second);

    const identities = model.create.mock.calls.map(
      ([record]) => record.identity,
    );
    expect(new Set(identities).size).toBe(2);
  });

  it('recomputes the policy identity when a concurrent partial update wins', async () => {
    const old = { ...policy, updatedAt: new Date('2026-10-23T00:00:00Z') };
    const current = {
      ...old,
      destination: 'updated-by-another-admin',
      updatedAt: new Date('2026-10-23T00:00:01Z'),
    };
    const findOneAndUpdate = jest
      .fn()
      .mockReturnValueOnce(query(null))
      .mockImplementationOnce((_filter, update) =>
        query({ ...current, ...update.$set, _id: 'id' }),
      );
    const model = {
      findById: jest
        .fn()
        .mockReturnValueOnce(query(old))
        .mockReturnValueOnce(query(current)),
      find: () => query([]),
      findOneAndUpdate,
    };
    const service = new PoliciesService(model as never, {} as never);

    await expect(
      service.update('id', { thresholdSeconds: 2 }),
    ).resolves.toMatchObject({
      destination: current.destination,
      thresholdSeconds: 2,
    });

    const [filter, update] = findOneAndUpdate.mock.calls[1];
    expect(filter).toEqual({ _id: 'id', updatedAt: current.updatedAt });
    expect(update.$set.identity).toContain(current.destination);
    expect(update.$set.updatedAt.getTime()).toBeGreaterThan(
      current.updatedAt.getTime(),
    );
  });
});
