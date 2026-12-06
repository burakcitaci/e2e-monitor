import { createHash, timingSafeEqual } from 'node:crypto';
import {
  CanActivate,
  Controller,
  ExecutionContext,
  ForbiddenException,
  Get,
  Header,
  Headers,
  Injectable,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';

type MonitorRole = 'admin' | 'operator';
const accessKey = 'monitor-access';
export const PublicMonitorRoute = () => SetMetadata(accessKey, 'public');
export const AdministratorOnly = () => SetMetadata(accessKey, 'admin');

@Injectable()
export class MonitorAccess {
  constructor(private readonly config: ConfigService) {}

  session(authorization: string | undefined) {
    const shared = this.config.get('MONITOR_ACCESS_MODE') === 'shared';
    return {
      shared,
      role: shared ? this.role(authorization) : ('admin' as const),
    };
  }

  private role(authorization: string | undefined): MonitorRole | null {
    const token = /^Bearer ([^\s]+)$/i.exec(authorization ?? '')?.[1];
    if (!token) return null;
    const digest = (value: string) =>
      createHash('sha256').update(value).digest();
    const supplied = digest(token);
    const admin = this.config.getOrThrow<string>('MONITOR_ADMIN_TOKEN');
    const operator = this.config.getOrThrow<string>('MONITOR_OPERATOR_TOKEN');
    if (timingSafeEqual(supplied, digest(admin))) return 'admin';
    if (timingSafeEqual(supplied, digest(operator))) return 'operator';
    return null;
  }
}

@Injectable()
export class MonitorAccessGuard implements CanActivate {
  constructor(
    private readonly access: MonitorAccess,
    private readonly reflector: Reflector,
  ) {}

  canActivate(context: ExecutionContext) {
    const required = this.reflector.getAllAndOverride<'public' | 'admin'>(
      accessKey,
      [context.getHandler(), context.getClass()],
    );
    if (required === 'public') return true;
    const request = context
      .switchToHttp()
      .getRequest<{ headers: { authorization?: string } }>();
    const { role, shared } = this.access.session(request.headers.authorization);
    if (shared)
      context
        .switchToHttp()
        .getResponse()
        .setHeader('Cache-Control', 'no-store');
    if (!role)
      throw new UnauthorizedException('Enter a valid monitor access token');
    if (required === 'admin' && role !== 'admin') {
      throw new ForbiddenException('Administrator access is required');
    }
    return true;
  }
}

@Controller('access')
@PublicMonitorRoute()
export class MonitorAccessController {
  constructor(private readonly access: MonitorAccess) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  getSession(@Headers('authorization') authorization: string | undefined) {
    return { success: true, data: this.access.session(authorization) };
  }
}
