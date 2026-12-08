import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsISO8601,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import {
  policyEvidenceOutcomes,
  policyHistoryRanges,
  type PolicyEvidenceOutcome,
} from '@e2e-monitor/entities';

export class PolicyHistoryQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsIn(policyHistoryRanges)
  minutes?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100000)
  evidencePage = 1;

  @IsOptional()
  @IsString()
  @MaxLength(256)
  evidenceSearch?: string;

  @IsOptional()
  @IsIn(policyEvidenceOutcomes)
  outcome?: PolicyEvidenceOutcome;

  @IsOptional()
  @IsISO8601({ strict: true, strictSeparator: true })
  @Matches(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/)
  at?: string;
}

export class CreatePolicyDto {
  @IsString() name!: string;
  @IsIn(['azure', 'aws']) provider!: 'azure' | 'aws';
  @IsOptional() @IsString() namespace?: string;
  @IsString() sourceService!: string;
  @IsString() destinationService!: string;
  @IsString() destination!: string;
  @IsString() subscription!: string;
  @Type(() => Number) @IsNumber() @Min(0.001) thresholdSeconds!: number;
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(100)
  requiredSuccessPercentage?: number;
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(43200)
  evaluationWindowMinutes?: number;
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  minimumSampleCount?: number;
  @IsOptional() @IsBoolean() enabled?: boolean;
}

export class UpdatePolicyDto {
  @IsOptional() @IsString() name?: string;
  @IsOptional() @IsIn(['azure', 'aws']) provider?: 'azure' | 'aws';
  @IsOptional() @IsString() namespace?: string;
  @IsOptional() @IsString() sourceService?: string;
  @IsOptional() @IsString() destinationService?: string;
  @IsOptional() @IsString() destination?: string;
  @IsOptional() @IsString() subscription?: string;
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0.001)
  thresholdSeconds?: number;
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(100)
  requiredSuccessPercentage?: number;
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(43200)
  evaluationWindowMinutes?: number;
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  minimumSampleCount?: number;
  @IsOptional() @IsBoolean() enabled?: boolean;
}
