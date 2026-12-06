import { type ExecutionContext } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import {
  AdministratorOnly,
  MonitorAccess,
  MonitorAccessGuard,
  PublicMonitorRoute,
} from './monitor-access';

class Routes {
  read() {
    return true;
  }
  @AdministratorOnly() write() {
    return true;
  }
  @PublicMonitorRoute() ingest() {
    return true;
  }
}

describe('monitor access', () => {
  const operator = 'o'.repeat(32);
  const admin = 'a'.repeat(32);
  const auth = new MonitorAccess(
    new ConfigService({
      MONITOR_ACCESS_MODE: 'shared',
      MONITOR_ADMIN_TOKEN: admin,
      MONITOR_OPERATOR_TOKEN: operator,
    }),
  );
  const guard = new MonitorAccessGuard(auth, new Reflector());
  const context = (action: keyof Routes, token?: string) =>
    ({
      getClass: () => Routes,
      getHandler: () => Routes.prototype[action],
      switchToHttp: () => ({
        getRequest: () => ({
          headers: { authorization: token ? `Bearer ${token}` : undefined },
        }),
        getResponse: () => ({ setHeader: jest.fn() }),
      }),
    }) as unknown as ExecutionContext;

  it('limits shared monitor writes to administrators and leaves capture authentication independent', () => {
    expect(() => guard.canActivate(context('read'))).toThrow(
      'Enter a valid monitor access token',
    );
    expect(() => guard.canActivate(context('read', 'capture-token'))).toThrow(
      'Enter a valid monitor access token',
    );
    expect(guard.canActivate(context('read', operator))).toBe(true);
    expect(() => guard.canActivate(context('write', operator))).toThrow(
      'Administrator access is required',
    );
    expect(guard.canActivate(context('write', admin))).toBe(true);
    expect(guard.canActivate(context('ingest'))).toBe(true);
  });
});
