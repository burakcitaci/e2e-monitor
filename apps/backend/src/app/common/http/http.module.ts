import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { ConfigurationModule } from '../../config/configuration.module';
import { AppConfigService } from '../../config/app-config.service';
import { LoggingModule } from '../logging/logging.module';
import { HttpExceptionFilter } from './http-exception.filter';
import { LoggingInterceptor } from './logging.interceptor';
import {
  MonitorAccess,
  MonitorAccessController,
  MonitorAccessGuard,
} from './monitor-access';

@Module({
  imports: [
    ConfigurationModule,
    LoggingModule,
    ThrottlerModule.forRootAsync({
      imports: [ConfigurationModule],
      inject: [AppConfigService],
      useFactory: (config: AppConfigService) => [
        { ttl: config.throttleTtl, limit: config.throttleLimit },
      ],
    }),
  ],
  controllers: [MonitorAccessController],
  providers: [
    MonitorAccess,
    { provide: APP_INTERCEPTOR, useClass: LoggingInterceptor },
    { provide: APP_FILTER, useClass: HttpExceptionFilter },
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: MonitorAccessGuard },
  ],
})
export class HttpModule {}
