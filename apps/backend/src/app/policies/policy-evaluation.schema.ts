import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

@Schema({ collection: 'PolicyEvaluations', timestamps: true })
export class PolicyEvaluation {
  @Prop({ required: true, index: true }) policyId!: string;
  @Prop({ required: true, index: true }) evaluatedAt!: Date;
  @Prop({ required: true, type: Object }) result!: Record<string, unknown>;
}

export const PolicyEvaluationSchema =
  SchemaFactory.createForClass(PolicyEvaluation);
const retentionDays = Number(process.env['POLICY_EVALUATION_RETENTION_DAYS']);
if (Number.isFinite(retentionDays) && retentionDays > 0) {
  PolicyEvaluationSchema.index(
    { createdAt: 1 },
    { expireAfterSeconds: retentionDays * 86400 },
  );
}
PolicyEvaluationSchema.index({ policyId: 1, evaluatedAt: -1 });
