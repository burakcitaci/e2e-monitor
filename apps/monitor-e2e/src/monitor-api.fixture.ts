import { test as base } from '@playwright/test';

export { expect } from '@playwright/test';
export const monitorApiExceptAccess =
  /\/api\/v1\/(?!(?:access|policy-notifications)$)/;
export const otherMonitorApi =
  /\/api\/v1\/(?!(?:access|policy-notifications|tracked-messages\/tracking\/summary)(?:\?|$))/;

export const test = base.extend<{ mockLocalAccess: void }>({
  mockLocalAccess: [
    async ({ page }, use) => {
      await page.route('**/api/v1/access', (route) =>
        route.fulfill({
          json: { success: true, data: { shared: false, role: 'admin' } },
        }),
      );
      await page.route('**/api/v1/policy-notifications', (route) =>
        route.fulfill({ json: { success: true, data: [] } }),
      );
      await page.route(
        '**/api/v1/tracked-messages/tracking/summary?*',
        (route) =>
          route.fulfill({
            json: {
              success: true,
              data: {
                items: [],
                counts: { total: 0, sqs: 0, sns: 0, 'azure-service-bus': 0 },
              },
            },
          }),
      );
      await use();
    },
    { auto: true },
  ],
});
