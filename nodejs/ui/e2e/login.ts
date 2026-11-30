import type { Page } from '@playwright/test';

export const password = 'ui-test-password';

export async function login(page: Page, value = password) {
  await page.getByLabel('パスワード', { exact: true }).fill(value);
  await page.getByRole('button', { name: 'ログイン', exact: true }).click();
}
