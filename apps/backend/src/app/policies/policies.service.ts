import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  CreatePolicyDto,
  PolicyHistoryQueryDto,
  UpdatePolicyDto,
} from './policy.dto';
import { Policy } from './policy.schema';
import { EvaluatorService } from './evaluator.service';

const MAX_POLICY_UPDATE_ATTEMPTS = 3;
const POLICY_IDENTITY_PREFIX = 'v2:';

type PolicyContractInput = Omit<CreatePolicyDto, 'name' | 'enabled'>;

const policyContract = (policy: PolicyContractInput) => ({
  provider: policy.provider ?? 'azure',
  namespace: policy.namespace?.trim() ?? '',
  sourceService: policy.sourceService.trim(),
  destinationService: policy.destinationService.trim(),
  destination: policy.destination.trim(),
  subscription: policy.subscription.trim(),
  thresholdSeconds: policy.thresholdSeconds,
  requiredSuccessPercentage: policy.requiredSuccessPercentage ?? 95,
  evaluationWindowMinutes: policy.evaluationWindowMinutes ?? 30,
  minimumSampleCount: policy.minimumSampleCount ?? 1,
});

function policyIdentity(policy: PolicyContractInput): string {
  const fields = Object.values(policyContract(policy)).map((value) =>
    typeof value === 'string' ? value.toLowerCase() : value,
  );
  return POLICY_IDENTITY_PREFIX + JSON.stringify(fields);
}

function isCurrentEvaluation(
  policy: Policy,
  evaluation: Record<string, unknown> | undefined,
) {
  if (!evaluation || !policy.updatedAt) return Boolean(evaluation);
  const updatedAt = new Date(policy.updatedAt).toISOString();
  return typeof evaluation['policyUpdatedAt'] === 'string'
    ? evaluation['policyUpdatedAt'] === updatedAt
    : String(evaluation['evaluatedAt']) >= updatedAt;
}

@Injectable()
export class PoliciesService {
  constructor(
    @InjectModel(Policy.name, 'MessageTrackingDb')
    private readonly model: Model<Policy>,
    private readonly evaluator: EvaluatorService,
  ) {}

  async list() {
    const policies = await this.model
      .find()
      .sort({ createdAt: -1 })
      .lean()
      .exec();
    const latest = await this.evaluator.latest(
      policies.map((policy) => String(policy._id)),
    );
    return policies.map((policy) => {
      const evaluation = latest.get(String(policy._id));
      return {
        ...this.serialize(policy),
        latestEvaluation: isCurrentEvaluation(policy, evaluation)
          ? evaluation
          : undefined,
      };
    });
  }
  async create(dto: CreatePolicyDto) {
    const identity = policyIdentity(dto);
    await this.ensureUniqueIdentity(identity);
    try {
      const created = await this.model.create({ ...dto, identity });
      return {
        ...this.serialize(created.toObject()),
        evaluationStatus: 'pending' as const,
      };
    } catch (error) {
      if ((error as { code?: number }).code === 11000) {
        throw new ConflictException('An identical policy already exists');
      }
      throw error;
    }
  }
  async update(id: string, dto: UpdatePolicyDto) {
    for (let attempt = 0; attempt < MAX_POLICY_UPDATE_ATTEMPTS; attempt++) {
      const existing = await this.model.findById(id).lean().exec();
      if (!existing) throw new NotFoundException('Policy not found');
      const merged = { ...existing, ...dto };
      const identity = policyIdentity(merged);
      const identityChanged = identity !== policyIdentity(existing);
      if (identityChanged) await this.ensureUniqueIdentity(identity, id);

      const previousUpdate = existing.updatedAt ?? null;
      // Keep compare-and-swap effective even for writes in the same millisecond.
      const updatedAt = new Date(
        Math.max(Date.now(), (previousUpdate?.getTime() ?? 0) + 1),
      );
      try {
        const result = await this.model
          .findOneAndUpdate(
            { _id: id, updatedAt: previousUpdate },
            {
              $set: {
                ...dto,
                provider: merged.provider ?? 'azure',
                namespace: merged.namespace ?? '',
                ...(identityChanged ? { identity } : {}),
                updatedAt,
              },
            },
            { new: true, runValidators: true, timestamps: false },
          )
          .lean()
          .exec();
        if (result) {
          return {
            ...this.serialize(result),
            evaluationStatus: 'pending' as const,
          };
        }
      } catch (error) {
        if ((error as { code?: number }).code === 11000) {
          throw new ConflictException('An identical policy already exists');
        }
        throw error;
      }
    }
    throw new ConflictException(
      'Policy changed concurrently. Retry the update',
    );
  }

  private async ensureUniqueIdentity(identity: string, excludingId?: string) {
    const candidates = await this.model
      .find({
        ...(excludingId ? { _id: { $ne: excludingId } } : {}),
        $or: [
          { identity },
          // Evaluate old records using their rule fields, including records without a key.
          { identity: { $not: /^v2:/ } },
        ],
      })
      .lean()
      .exec();
    if (candidates.some((policy) => policyIdentity(policy) === identity)) {
      throw new ConflictException('An identical policy already exists');
    }
  }
  async remove(id: string) {
    const result = await this.model.findByIdAndDelete(id).lean().exec();
    if (!result) throw new NotFoundException('Policy not found');
    await this.evaluator.removeHistory(id);
    return { id };
  }

  async detail(id: string, query: PolicyHistoryQueryDto) {
    const policy = await this.model.findById(id).lean().exec();
    if (!policy) throw new NotFoundException('Policy not found');
    const evaluations = await this.evaluator.history(id);
    return {
      policy: this.serialize(policy),
      latestEvaluation: [...evaluations]
        .reverse()
        .find((evaluation) => isCurrentEvaluation(policy, evaluation)),
      evaluations,
      analysis: query.minutes
        ? await this.evaluator.analyzeRange(policy, query.minutes, query)
        : undefined,
    };
  }

  async preview(dto: CreatePolicyDto) {
    const contract = policyContract(dto);
    const result = await this.evaluator.analyzeRange(
      {
        ...contract,
        _id: 'preview',
        effectiveFrom: new Date(0),
        enabled: dto.enabled ?? true,
      },
      contract.evaluationWindowMinutes,
    );
    const { messages: _messages, ...summary } = result;
    return summary;
  }

  async evaluate(id: string) {
    const policy = await this.model.findById(id).lean().exec();
    if (!policy) throw new NotFoundException('Policy not found');
    return this.evaluator.evaluateOne(policy);
  }

  private serialize<T extends { _id: unknown }>(policy: T) {
    const serializable = { ...policy } as T & { identity?: string };
    delete serializable.identity;
    return { ...serializable, _id: String(policy._id) };
  }
}
