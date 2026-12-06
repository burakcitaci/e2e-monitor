import {
  Body,
  ConflictException,
  Controller,
  Headers,
  Post,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CaptureEventDto } from './capture-event.dto';
import { CaptureService } from './capture.service';
import { CaptureConflictError } from './capture-state';
import { PublicMonitorRoute } from '../common/http/monitor-access';

@Controller('events')
@PublicMonitorRoute()
export class CaptureController {
  constructor(
    private readonly capture: CaptureService,
    private readonly config: ConfigService,
  ) {}

  @Post()
  async ingest(
    @Headers('authorization') authorization: string | undefined,
    @Body() event: CaptureEventDto,
  ) {
    const token =
      this.config.get<string>('CAPTURE_TOKEN') || 'local-capture-token';
    if (authorization !== `Bearer ${token}`)
      throw new UnauthorizedException('Invalid capture token');
    try {
      return { success: true, data: await this.capture.ingest(event) };
    } catch (error) {
      if (error instanceof CaptureConflictError) {
        throw new ConflictException(error.message);
      }
      throw error;
    }
  }
}
