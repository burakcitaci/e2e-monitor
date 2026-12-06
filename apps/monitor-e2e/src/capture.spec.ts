import { expect, test } from './monitor-api.fixture';

test('application reports progress from sent to received and complete on polling', async ({
  page,
}) => {
  let phase: 'sent' | 'received' | 'completed' = 'sent';
  let polls = 0;
  const captureId = '1c0b1ac8-f2c6-422e-9921-3e438801b2d1';
  await page.route(
    '**/api/v1/tracked-messages/tracking/summary?*',
    async (route) => {
      polls++;
      await route.fulfill({
        json: {
          success: true,
          data: {
            counts: { sqs: 0, sns: 0, 'azure-service-bus': 1, total: 1 },
            items: [
              {
                _id: 'capture-row',
                messageId: 'broker-id',
                captureId,
                namespace: 'localhost',
                trackingSource: 'capture',
                sentBy: 'financing-api',
                sentAt: '2026-10-22T19:00:00Z',
                emulatorType: 'azure-service-bus',
                queue: 'application-events',
                status: phase,
                subscriberCount: phase === 'sent' ? 0 : 2,
                completedCount: phase === 'completed' ? 2 : 0,
              },
            ],
          },
        },
      });
    },
  );
  await page.goto('/');
  const row = page.getByRole('row').filter({ hasText: 'broker-id' });
  await expect(row).toContainText('financing-api');
  await expect(row).toContainText('Application report');
  await expect(row.getByText('Sent', { exact: true })).toBeVisible();
  await expect(row.getByRole('link', { name: 'broker-id' })).toHaveAttribute(
    'href',
    '/messages/capture-row',
  );
  await expect(
    row.getByRole('button', { name: 'Receive / settle' }),
  ).toHaveCount(0);
  phase = 'received';
  await expect(row).toContainText('0 of 2 complete', { timeout: 10000 });
  await expect(row.getByText('Received', { exact: true })).toBeVisible();
  await expect(row.getByText('Completed', { exact: true })).toHaveCount(0);
  phase = 'completed';
  await expect(row.getByText('Completed', { exact: true })).toBeVisible({
    timeout: 10000,
  });
  await expect(row).toContainText('2 of 2 complete');
  await expect(
    page.getByRole('row').filter({ hasText: 'broker-id' }),
  ).toHaveCount(1);
  expect(polls).toBeGreaterThanOrEqual(3);
});
