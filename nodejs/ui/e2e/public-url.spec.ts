import { test, expect } from '@playwright/test';

test('public URL can be saved in Settings, used for push issuance, restored and reset', async ({ page, request }) => {
  await page.goto('/app/?page=settings');
  await page.getByLabel('管理 API キー', { exact: true }).fill('ui-integration-key');
  await page.getByRole('button', { name: '接続する', exact: true }).click();
  const section = page.getByRole('region', { name: '公開 URL 設定' });
  await expect(section.getByText(/現在の公開 URL:/)).toContainText('http://127.0.0.1:3187');
  await section.getByLabel('公開ベース URL', { exact: true }).fill('https://public.example:8443/');
  await section.getByRole('button', { name: '公開 URL を保存', exact: true }).click();
  await expect(section.getByRole('status')).toContainText('公開 URL を保存しました');
  await expect(page.getByLabel('API ベース URL', { exact: true })).toHaveValue('https://public.example:8443/api/v1');
  const headers = { Authorization: 'Bearer ui-integration-key' };
  const created = await request.post('/api/monitors', { headers, data: { name: 'Public URL test', check_type: 'push' } });
  const monitor = await created.json();
  expect(monitor.push_url).toMatch(/^https:\/\/public\.example:8443\/api\/push\//);
  await request.delete(`/api/monitors/${monitor.uuid}`, { headers });
  await page.reload();
  await page.getByLabel('管理 API キー', { exact: true }).fill('ui-integration-key');
  await page.getByRole('button', { name: '接続する', exact: true }).click();
  await expect(section.getByLabel('公開ベース URL', { exact: true })).toHaveValue('https://public.example:8443');
  await section.getByLabel('公開ベース URL', { exact: true }).fill('https://public.example/app/');
  await section.getByRole('button', { name: '公開 URL を保存', exact: true }).click();
  await expect(section.getByRole('alert')).toContainText('パス');
  await section.getByRole('button', { name: '環境変数・既定値に戻す' }).click();
  await expect(section.getByLabel('公開ベース URL', { exact: true })).toHaveValue('');
  await expect(page.getByLabel('API ベース URL', { exact: true })).toHaveValue('http://127.0.0.1:3187/api/v1');
});
