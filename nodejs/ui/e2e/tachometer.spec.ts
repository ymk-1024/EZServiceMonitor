import { test, expect } from '@playwright/test';

test('数値をタコメータ表示し、範囲と表示方法を保存できる', async ({ page, request }) => {
  const created = await request.post('/api/monitors', { headers: { Authorization: 'Bearer ui-integration-key' }, data: {
    name: 'タコメータ確認', check_type: 'push', interval: 86400,
    check_items: { json_fields: [{ path: ['cpu'], type: 'number', title: 'CPU' }] },
  } });
  expect(created.ok()).toBeTruthy();
  const monitor = await created.json();
  expect((await request.post(monitor.push_url, { data: { status: 'up', cpu: 42.5 } })).ok()).toBeTruthy();
  await page.goto('/app/');
  await page.getByRole('button', { name: '設定', exact: true }).click();
  await page.getByLabel('管理 API キー', { exact: true }).fill('ui-integration-key');
  await page.getByRole('button', { name: '接続する', exact: true }).click();
  await page.getByRole('button', { name: '監視ダッシュボード', exact: true }).click();
  await page.getByRole('button', { name: 'カードを追加', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('表示する監視', { exact: true }).selectOption(monitor.uuid);
  await dialog.getByLabel('カードの内容', { exact: true }).selectOption('json');
  await dialog.getByLabel('数値の表示', { exact: true }).selectOption('gauge');
  await dialog.getByLabel('メーターの最大値', { exact: true }).fill('0');
  await expect(dialog.getByRole('button', { name: '追加する', exact: true })).toBeDisabled();
  await dialog.getByLabel('メーターの最大値', { exact: true }).fill('100');
  await dialog.getByRole('button', { name: '追加する', exact: true }).click();
  const gauge = page.getByRole('img', { name: /CPU のタコメータ: 42.5/ });
  await expect(gauge).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: '設定', exact: true }).click();
  await page.getByLabel('管理 API キー', { exact: true }).fill('ui-integration-key');
  await page.getByRole('button', { name: '接続する', exact: true }).click();
  await page.getByRole('button', { name: '監視ダッシュボード', exact: true }).click();
  await expect(gauge).toBeVisible();
  const needle = gauge.locator('line').last();
  await needle.evaluate(element => {
    element.addEventListener('transitionrun', () => element.setAttribute('data-animated', 'true'), { once: true });
  });
  expect((await request.post(monitor.push_url, { data: { status: 'up', cpu: 90 } })).ok()).toBeTruthy();
  await page.getByRole('button', { name: '最新の状態に更新', exact: true }).click();
  const updatedGauge = page.getByRole('img', { name: /CPU のタコメータ: 90/ });
  const updatedNeedle = updatedGauge.locator('line').last();
  await expect(updatedNeedle).toHaveAttribute('data-animated', 'true');
  await updatedNeedle.evaluate(async element => {
    await Promise.all(element.getAnimations().map(animation => animation.finished));
  });
  const angle = await updatedNeedle.evaluate(element => {
    const matrix = new DOMMatrix(getComputedStyle(element).transform);
    return Math.atan2(matrix.b, matrix.a) * 180 / Math.PI;
  });
  expect(angle).toBeCloseTo(6, 1);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(updatedNeedle).toHaveCSS('transition-duration', '0s');
  expect((await request.post(monitor.push_url, { data: { status: 'up', cpu: 42.5 } })).ok()).toBeTruthy();
  await page.getByRole('button', { name: '最新の状態に更新', exact: true }).click();
  await expect(gauge).toBeVisible();
  await page.getByRole('button', { name: 'CPU のカード内容を編集', exact: true }).click();
  await expect(dialog.getByLabel('メーターの最大値', { exact: true })).toHaveValue('100');
  await dialog.getByLabel('メーターの最大値', { exact: true }).fill('10');
  await dialog.getByRole('button', { name: '変更を保存', exact: true }).click();
  await expect(page.getByText('設定範囲外（0 ～ 10）', { exact: true })).toBeVisible();
  await page.screenshot({ path: 'test-results/tachometer.png', fullPage: true });
  await page.getByRole('button', { name: 'CPU のカード内容を編集', exact: true }).click();
  await dialog.getByLabel('数値の表示', { exact: true }).selectOption('graph');
  await dialog.getByRole('button', { name: '変更を保存', exact: true }).click();
  await expect(page.getByRole('img', { name: 'CPU の数値グラフ', exact: true })).toBeVisible();
});
