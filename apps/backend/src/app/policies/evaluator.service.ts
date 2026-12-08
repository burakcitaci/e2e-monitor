import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { CaptureService } from '../capture/capture.service';
import { PolicyEvaluation } from './policy-evaluation.schema';
import { evaluatePolicy, EvaluationPolicy } from './policy-evaluator';
import { Policy } from './policy.schema';
import { latencyBuckets } from '@e2e-monitor/entities';
import { PolicyHistoryQueryDto } from './policy.dto';
import { PolicyNotificationsService } from './policy-notifications.service';

const EVALUATION_INTERVAL_MS = 30_000;
const MAX_HISTORY = 240;

@Injectable()
export class EvaluatorService
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(EvaluatorService.name);
  private timer?: ReturnType<typeof setInterval>;
  private running = false;

  constructor(
    @InjectModel(Policy.name, 'MessageTrackingDb')
    private readonly policies: Model<Policy>,
    @InjectModel(PolicyEvaluation.name, 'MessageTrackingDb')
    private readonly evaluations: Model<PolicyEvaluation>,
    private readonly capture: CaptureService,
    private readonly notifications: PolicyNotificationsService,
  ) {}

  onApplicationBootstrap() {
    void this.evaluateAll();
    this.timer = setInterval(
      () => void this.evaluateAll(),
      EVALUATION_INTERVAL_MS,
    );
    this.timer.unref?.();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async evaluateAll() {
    if (this.running) return;
    this.running = true;
    try {
      const policies = await this.policies.find().lean().exec();
      for (const policy of policies) {
        try {
          await this.evaluateOne(policy);
        } catch {
          this.logger.error(
            `Policy evaluation failed for ${String(policy._id)}`,
          );
        }
      }
    } catch {
      this.logger.error('Scheduled policy evaluation failed');
    } finally {
      this.running = false;
    }
  }

  async evaluateOne(policy: Policy & { _id: unknown }) {
    const evaluatedAt = new Date();
    const { messages, ...result } = this.result(
      policy,
      await this.capture.statesInRange(
        policy.namespace,
        policy.destination,
        new Date(
          evaluatedAt.getTime() - policy.evaluationWindowMinutes * 60000,
        ),
        evaluatedAt,
      ),
      evaluatedAt,
    );
    void messages;
    await this.evaluations.create({
      policyId: String(policy._id),
      evaluatedAt,
      result: { ...result, policyUpdatedAt: policy.updatedAt?.toISOString() },
    });
    try {
      await this.notifications.record(policy, result.status, evaluatedAt);
    } catch {
      this.logger.error(
        `Policy notification update failed for ${String(policy._id)}`,
      );
    }
    return result;
  }

  async latest(policyIds: string[]) {
    if (!policyIds.length) return new Map<string, Record<string, unknown>>();
    const rows = await this.evaluations
      .aggregate<{ _id: string; result: Record<string, unknown> }>([
        { $match: { policyId: { $in: policyIds } } },
        { $unset: 'result.messages' },
        { $sort: { 'result.policyUpdatedAt': -1, evaluatedAt: -1 } },
        { $group: { _id: '$policyId', result: { $first: '$result' } } },
      ])
      .exec();
    return new Map(rows.map((row) => [row._id, row.result]));
  }

  async analyzeRange(
    policy: EvaluationPolicy & { _id: unknown; name?: string },
    minutes: number,
    evidence?: Pick<
      PolicyHistoryQueryDto,
      'evidencePage' | 'evidenceSearch' | 'outcome' | 'at'
    >,
  ) {
    const now = evidence?.at ? new Date(evidence.at) : new Date();
    const from = new Date(now.getTime() - minutes * 60_000);
    const captures = await this.capture.statesInRange(
      policy.namespace ?? '',
      policy.destination,
      from,
      now,
    );
    const result = {
      ...this.result(
        { ...policy, effectiveFrom: from, evaluationWindowMinutes: minutes },
        captures,
        now,
      ),
      from: from.toISOString(),
      to: now.toISOString(),
    };
    if (!evidence) return result;

    const { messages, ...summary } = result;
    const search = evidence.evidenceSearch?.trim().toLowerCase();
    const { outcome } = evidence;
    const matching = messages.filter((message) => {
      const matchesOutcome =
        outcome === 'missed'
          ? message.outcome === 'late' || message.outcome === 'missing'
          : !outcome || outcome === message.outcome;
      return (
        matchesOutcome &&
        (!search ||
          message.messageId.toLowerCase().includes(search) ||
          message.detailId.includes(search))
      );
    });
    matching.sort(
      (a, b) =>
        Date.parse(b.sentAt) - Date.parse(a.sentAt) ||
        b.detailId.localeCompare(a.detailId),
    );
    const size = 25;
    const start = (evidence.evidencePage - 1) * size;
    const aggregate = minutes >= 1440 || messages.length > 120;
    return {
      ...summary,
      messages: aggregate ? [] : messages,
      buckets: aggregate
        ? latencyBuckets(messages, from.getTime(), now.getTime())
        : undefined,
      evidence: {
        items: matching.slice(start, start + size),
        total: matching.length,
        size,
      },
    };
  }

  async history(policyId: string) {
    const rows = await this.evaluations
      .find({ policyId })
      .sort({ evaluatedAt: -1 })
      .limit(MAX_HISTORY)
      .select({ 'result.messages': 0 })
      .lean()
      .exec();
    return rows.map((row) => row.result).reverse();
  }

  async removeHistory(policyId: string) {
    await this.evaluations.deleteMany({ policyId }).exec();
  }

  private result(
    policy: EvaluationPolicy & { _id: unknown },
    captures: Awaited<ReturnType<CaptureService['statesInRange']>>,
    evaluatedAt: Date,
  ) {
    return {
      policyId: String(policy._id),
      thresholdSeconds: policy.thresholdSeconds,
      requiredSuccessPercentage: policy.requiredSuccessPercentage,
      evaluatedAt: evaluatedAt.toISOString(),
      ...evaluatePolicy(policy, captures, evaluatedAt),
    };
  }
}
