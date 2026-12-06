import type { Request } from 'express';

export function httpLogLabel(request?: Request): string {
  const route: unknown = request?.route?.path;
  return `${request?.method ?? 'HTTP'} ${typeof route === 'string' ? route : '(unmatched route)'}`;
}
