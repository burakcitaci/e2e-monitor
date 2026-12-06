import { expect, test, monitorApiExceptAccess } from './monitor-api.fixture';

const id = 'a'.repeat(64);
const message = {
  _id: id,
  detailId: id,
  trackingSource: 'capture',
  captureId: 'capture-123',
  messageId: 'broker-123',
  namespace: 'localhost',
  sentBy: 'financing-api',
  body: '{"amount":42}',
  queue: 'application-events',
  emulatorType: 'azure-service-bus',
  sentAt: '2026-10-22T19:00:00Z',
  status: 'received',
  receivedBy: 'orders-consumer',
  disposition: 'complete',
  deliveries: [
    {
      service: 'orders-consumer',
      subscription: 'logging-service',
      receivedAt: '2026-10-22T19:00:00.100Z',
      completedAt: '2026-10-22T19:00:00.150Z',
    },
    {
      service: 'analytics',
      subscription: 'analytics-processor',
      receivedAt: '2026-10-22T19:00:00.300Z',
    },
  ],
};

const { body: _body, deliveries: _deliveries, ...messageMetadata } = message;
const summary = { ...messageMetadata, subscriberCount: 2, completedCount: 1 };
const summaryResponse = (item: typeof summary) => ({
  items: [item],
  counts: {
    sqs: 0,
    sns: Number(item.emulatorType === 'sns'),
    'azure-service-bus': Number(item.emulatorType === 'azure-service-bus'),
    total: 1,
  },
});

test('prefills a policy from a capture and previews it without saving', async ({
  page,
}) => {
  await page.route(monitorApiExceptAccess, async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/policies/preview')) {
      expect(route.request().method()).toBe('POST');
      expect(route.request().postDataJSON()).toMatchObject({
        provider: 'azure',
        namespace: 'localhost',
        sourceService: 'financing-api',
        destinationService: 'orders-consumer',
        destination: 'application-events',
        subscription: 'logging-service',
      });
      return route.fulfill({
        json: {
          success: true,
          data: {
            policyId: 'preview',
            status: 'pass',
            counts: {
              total: 1,
              eligible: 1,
              pending: 0,
              passed: 1,
              late: 0,
              missing: 0,
            },
            successPercentage: 100,
            p95Seconds: 0.1,
            thresholdSeconds: 1,
            requiredSuccessPercentage: 95,
            evaluatedAt: '2026-11-19T09:00:00Z',
          },
        },
      });
    }
    expect(route.request().method()).toBe('GET');
    return route.fulfill({
      json: {
        success: true,
        data: path.endsWith(`/tracking/${id}`) ? message : [],
      },
    });
  });
  await page.goto(`/messages/${id}`);
  await page
    .getByRole('article')
    .filter({ hasText: 'orders-consumer' })
    .getByRole('link', { name: 'Create policy from this delivery' })
    .click();
  const sheet = page.getByRole('dialog', { name: 'Create policy' });
  await expect(sheet.getByLabel('Topic or queue')).toHaveValue(
    'application-events',
  );
  await expect(sheet.getByLabel('Subscription')).toHaveValue('logging-service');
  await sheet
    .getByRole('button', { name: 'Preview with recent captures' })
    .click();
  await expect(sheet.getByText(/1 passed · 0 late/)).toBeVisible();
  await expect(sheet).toBeVisible();
});

test('SNS captures are accepted and labeled as SNS in the list and detail', async ({
  page,
}) => {
  const sns = {
    ...message,
    emulatorType: 'sns',
    namespace: 'arn:aws:sns:us-east-1:000000000000',
    deliveries: [{ ...message.deliveries[0], subscription: 'orders-events' }],
  };
  await page.route(monitorApiExceptAccess, async (route) => {
    const path = new URL(route.request().url()).pathname;
    await route.fulfill({
      json: {
        success: true,
        data: path.endsWith(`/tracking/${id}`)
          ? sns
          : path.endsWith('/tracking/summary')
            ? summaryResponse({
                ...summary,
                emulatorType: 'sns',
                subscriberCount: 1,
              })
            : [],
      },
    });
  });
  await page.goto('/');
  await expect(page.getByText('SNS', { exact: true })).toBeVisible();
  await page.goto(`/messages/${id}`);
  await expect(page.getByText('AWS SNS', { exact: true })).toBeVisible();
  await expect(
    page.getByText('orders-events', { exact: true }).first(),
  ).toBeVisible();
});

test('compact list opens a refreshable message detail with payload, subscriber analysis and timeline', async ({
  page,
}) => {
  let complete = false;
  await page.route(monitorApiExceptAccess, async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith(`/tracking/${id}`)) {
      const data = structuredClone(message);
      if (complete) data.deliveries[1].completedAt = '2026-10-22T19:00:00.400Z';
      await route.fulfill({ json: { success: true, data } });
    } else {
      await route.fulfill({
        json: {
          success: true,
          data: url.pathname.endsWith('/tracking/summary')
            ? summaryResponse(summary)
            : [],
        },
      });
    }
  });
  await page.goto('/');
  await expect(
    page.getByRole('columnheader', { name: 'Subscriber deliveries' }),
  ).toBeVisible();
  const row = page.getByRole('row').filter({ hasText: message.messageId });
  await expect(row.getByText('1 of 2 complete', { exact: true })).toBeVisible();
  await expect(row.getByText('Received', { exact: true })).toBeVisible();
  await expect(page.getByText(message.body, { exact: true })).toHaveCount(0);
  await row.getByRole('cell').filter({ hasText: 'application-events' }).click();
  await expect(page).toHaveURL(new RegExp(`/messages/${id}$`));
  await expect(
    page.getByRole('heading', { name: 'Message details' }),
  ).toBeVisible();
  await expect(
    page.getByRole('region', { name: 'Completed', exact: true }),
  ).toContainText('1 / 2');
  await expect(
    page.getByRole('region', { name: 'Average delivery time' }),
  ).toContainText('200 ms');
  await expect(
    page.getByRole('region', { name: 'Average processing time' }),
  ).toContainText('50 ms');
  await expect(page.getByText('capture-123', { exact: true })).toBeVisible();
  await expect(page.locator('pre')).toContainText('"amount": 42');
  await expect(
    page.getByRole('heading', { name: 'Reported timeline' }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole('region', { name: 'Completed', exact: true }),
  ).toContainText('1 / 2');
  complete = true;
  await expect(
    page.getByRole('region', { name: 'Completed', exact: true }),
  ).toContainText('2 / 2', { timeout: 10000 });
  await page.getByRole('link', { name: 'Back to messages' }).click();
  await expect(page).toHaveURL(/\/$/);
  const restoredRow = page
    .getByRole('row')
    .filter({ hasText: message.messageId });
  await restoredRow.focus();
  await restoredRow.press('Enter');
  await expect(page).toHaveURL(new RegExp(`/messages/${id}$`));
});

test('a missing detail shows a useful not-found state', async ({ page }) => {
  await page.route(monitorApiExceptAccess, (route) =>
    route.fulfill({ status: 404, json: { message: 'Message not found' } }),
  );
  await page.goto('/messages/missing');
  await expect(
    page.getByRole('heading', { name: 'Message not found' }),
  ).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Back to messages' }),
  ).toBeVisible();
});

test('mobile detail handles missing reports and inconsistent clocks', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route(monitorApiExceptAccess, (route) =>
    route.fulfill({
      json: {
        success: true,
        data: {
          ...message,
          deliveries: [
            {
              service: 'B',
              subscription: 'logging-service',
              receivedAt: '2026-10-22T18:59:59Z',
            },
          ],
        },
      },
    }),
  );
  await page.goto(`/messages/${id}`);
  await expect(page.getByRole('alert')).toContainText('Clock inconsistency');
  await expect(
    page.getByRole('region', { name: 'Average delivery time' }),
  ).toContainText('Not available');
  await expect(
    page.getByRole('region', { name: 'Completed', exact: true }),
  ).toContainText('0 / 1');
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});
