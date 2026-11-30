import { login } from './login';
import { test, expect } from '@playwright/test';

test('Discord settings connect, select channel, test notification and delete without exposing token', async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  let status = { configured: false, connected: false, busy: false, botName: null as string | null, channelId: '', error: '', lastSentAt: null as string | null, inviteUrl: null as string | null };
  let notifications = 0;
  await page.route('**/api/discord**', async route => {
    const path = new URL(route.request().url()).pathname;
    const method = route.request().method();
    if (path.endsWith('/channels')) return route.fulfill({ json: [{ id: '123456789012345678', name: 'My Server / #alerts' }] });
    if (path.endsWith('/test')) { notifications++; status.lastSentAt = new Date().toISOString(); }
    if (method === 'PUT') {
      const body = route.request().postDataJSON();
      if (body.token) {
        expect(body.token).toBe('private-bot-token');
        status = { ...status, configured: true, connected: true, botName: 'Monitor#0001', inviteUrl: 'https://discord.com/oauth2/authorize?client_id=123&scope=bot%20applications.commands', channelId: '' };
      } else status.channelId = body.channelId;
    }
    if (method === 'DELETE') status = { ...status, configured: false, connected: false, botName: null, channelId: '', inviteUrl: null };
    await route.fulfill({ json: status });
  });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/app/');
  await login(page);
  await page.getByRole('button', { name: '設定', exact: true }).click();
  const dialog = page.getByRole('region', { name: 'Discord Bot 設定' });
  await expect(dialog.getByText('接続状態: 未設定')).toBeVisible();
  await expect(dialog.getByRole('button', { name: '保存して接続' })).toBeDisabled();
  await dialog.getByLabel('Bot トークン', { exact: true }).fill('private-bot-token');
  await dialog.getByRole('button', { name: '保存して接続' }).click();
  await expect(dialog.getByLabel('Bot トークン', { exact: true })).toHaveValue('');
  await expect(dialog.getByRole('link', { name: /Bot を Discord/ })).toHaveAttribute('href', /client_id=123/);
  await dialog.getByRole('button', { name: 'チャンネル一覧を更新' }).click();
  await dialog.getByLabel('通知先チャンネル', { exact: true }).selectOption('123456789012345678');
  await dialog.getByRole('button', { name: '通知先を保存' }).click();
  await dialog.getByRole('button', { name: 'テスト通知を送信' }).click();
  await expect(dialog.getByText('テスト通知を送信しました。')).toBeVisible();
  expect(notifications).toBe(1);
  await page.screenshot({ path: testInfo.outputPath('settings-desktop.png'), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(dialog).toBeVisible();
  expect(await dialog.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('settings-mobile.png'), fullPage: true });
  await page.getByRole('button', { name: '監視ダッシュボード', exact: true }).click();
  await page.getByRole('button', { name: '設定', exact: true }).click();
  await expect(dialog.getByLabel('通知先チャンネル', { exact: true })).toHaveValue('123456789012345678');
  await dialog.getByRole('button', { name: '接続解除・設定を削除' }).click();
  await dialog.getByRole('button', { name: '設定を削除する', exact: true }).click();
  await expect(dialog.getByText('接続状態: 未設定')).toBeVisible();
  expect(errors).toEqual([]);
});

test('ログアウトすると管理画面が閉じ、ログイン画面に戻る', async ({ page, request }) => {
  await page.goto('/app/?discord=1');
  await expect(page.getByRole('heading', { name: 'EZ Monitor にログイン' })).toBeVisible();
  await login(page);
  await expect(page.getByRole('region', { name: 'Discord Bot 設定' })).toBeVisible();
  await page.getByRole('button', { name: 'ログアウト', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'EZ Monitor にログイン' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'EZ Monitor にログイン' })).toBeVisible();
  expect((await request.get('/api/monitors')).status()).toBe(401);
});
