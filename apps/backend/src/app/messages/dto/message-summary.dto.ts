import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { emulatorTypes } from '../message.schema';

export class MessageSummaryQuery {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100000)
  page = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 25;

  @IsOptional()
  @IsIn(['hour', 'day', 'week', 'all'])
  range?: 'hour' | 'day' | 'week' | 'all';

  @IsOptional()
  @IsString()
  @MaxLength(256)
  id?: string;

  @IsOptional()
  @IsString()
  @MaxLength(260)
  destination?: string;

  @IsOptional()
  @IsString()
  @MaxLength(260)
  publisher?: string;

  @IsOptional()
  @IsIn(emulatorTypes)
  broker?: string;

  @IsOptional()
  @IsIn([
    'sent',
    'processing',
    'received',
    'completed',
    'abandon',
    'defer',
    'deadletter',
  ])
  status?: string;
}
