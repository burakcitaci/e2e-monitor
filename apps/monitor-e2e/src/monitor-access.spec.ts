import { expect, test } from './monitor-api.fixture';

test('shared monitor requires a token and distinguishes operator actions', async ({
  page,
}) => {
  await page.route('**/api/v1/access', (route) => {
    const authorization = route.request().headers()['authorization'];
    const role = authorization === 'Bearer operator-token' ? 'operator' : null;
    return route.fulfill({
      json: { success: true, data: { shared: true, role } },
    });
  });
  await page.route('**/api/v1/policies', (route) => {
    expect(route.request().headers()['authorization']).toBe(
      'Bearer operator-token',
    );
    return route.fulfill({ json: { success: true, data: [] } });
  });
  await page.goto('/policies');
  await expect(
    page.getByRole('heading', { name: 'Sign in to E2E Monitor' }),
  ).toBeVisible();
  await page.getByLabel('Access token').fill('invalid');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('alert')).toHaveText(
    'Enter a valid monitor access token.',
  );
  await page.getByLabel('Access token').fill('operator-token');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(
    page.getByRole('heading', { name: 'Policies', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Create policy', exact: true }),
  ).toHaveCount(0);
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(
    page.getByRole('heading', { name: 'Sign in to E2E Monitor' }),
  ).toBeVisible();
});
