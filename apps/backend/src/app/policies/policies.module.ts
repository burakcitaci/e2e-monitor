import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { CaptureModule } from '../capture/capture.module';
import { PoliciesController } from './policies.controller';
import { PoliciesService } from './policies.service';
import { Policy, PolicySchema } from './policy.schema';
import {
  PolicyEvaluation,
  PolicyEvaluationSchema,
} from './policy-evaluation.schema';
import { EvaluatorService } from './evaluator.service';
import { PolicyNotificationsController } from './policy-notifications.controller';
import { PolicyNotificationsService } from './policy-notifications.service';

@Module({
  imports: [
    CaptureModule,
    MongooseModule.forFeature(
      [
        { name: Policy.name, schema: PolicySchema },
        { name: PolicyEvaluation.name, schema: PolicyEvaluationSchema },
      ],
      'MessageTrackingDb',
    ),
  ],
  controllers: [PoliciesController, PolicyNotificationsController],
  providers: [PoliciesService, EvaluatorService, PolicyNotificationsService],
})
export class PoliciesModule {}
