import { test, expect } from './monitor-api.fixture';

test.describe('Tracking Messages', () => {
  test.beforeEach(async ({ page }) => {
    await page.route(
      '**/api/v1/tracked-messages/tracking/summary?*',
      (route) => {
        const params = new URL(route.request().url()).searchParams;
        const item = {
          _id: '507f1f77bcf86cd799439011',
          messageId: 'message-1',
          sentBy: 'smoke-test',
          sentAt: '2026-01-01T00:00:00.000Z',
          status: 'completed',
          trackingSource: 'legacy',
          emulatorType: 'sqs',
        };
        const found = !params.has('id') || params.get('id') === item.messageId;
        const total = found ? 1 : 0;
        return route.fulfill({
          json: {
            success: true,
            data: {
              items: found ? [item] : [],
              counts: { sqs: total, sns: 0, 'azure-service-bus': 0, total },
            },
          },
        });
      },
    );
    await page.goto('/');
  });

  test('loads the shell and message table', async ({ page }) => {
    await expect(page).toHaveTitle(/E2E Monitor|Monitor/i);
    await expect(page.locator('[data-sidebar="sidebar"]')).toBeVisible();
    await expect(
      page.getByRole('columnheader', { name: 'Message ID' }),
    ).toBeVisible();
    await expect(
      page.getByRole('columnheader', { name: 'Status' }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Toggle theme' }),
    ).toBeVisible();
  });

  test('reports a summary API failure', async ({ page }) => {
    await page.route('**/api/v1/tracked-messages/tracking/summary?*', (route) =>
      route.fulfill({ status: 400, json: { message: 'Invalid filters' } }),
    );
    await page.reload();
    await expect(page.getByRole('alert')).toContainText(
      'Could not load messages',
    );
  });

  test('keeps message filters in the URL and reapplies them on reload', async ({
    page,
  }) => {
    await expect(page.getByRole('link', { name: 'message-1' })).toBeVisible();
    await page.getByLabel('Message or capture ID').fill('unknown-id');
    await page.getByRole('button', { name: 'Apply filters' }).click();
    await expect(page).toHaveURL(/id=unknown-id/);
    await expect(
      page.getByText('No messages match these filters or this page.'),
    ).toBeVisible();
    await page.reload();
    await expect(page.getByLabel('Message or capture ID')).toHaveValue(
      'unknown-id',
    );
    await page.getByRole('button', { name: 'Clear filters' }).click();
    await expect(page.getByRole('link', { name: 'message-1' })).toBeVisible();
  });
});
