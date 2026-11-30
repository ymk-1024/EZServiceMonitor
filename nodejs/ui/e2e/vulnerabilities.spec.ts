import { test, expect } from '@playwright/test';

test('register another service manifest and show unresolved dependencies', async ({ page }) => {
  await page.goto('/app/?page=settings');
  await page.getByLabel('管理 API キー', { exact: true }).fill('ui-integration-key');
  await page.getByRole('button', { name: '接続する', exact: true }).click();
  await page.getByRole('button', { name: '脆弱性監視', exact: true }).click();
  await page.getByLabel('脆弱性監視の登録名').fill('外部決済サービス');
  await page.getByLabel('依存関係ファイル').setInputFiles({ name: 'package.json', mimeType: 'application/json', buffer: Buffer.from('{"dependencies":{"express":"^5.0.0"}}') });
  await page.getByRole('button', { name: '登録', exact: true }).click();
  await expect(page.getByRole('heading', { name: '外部決済サービス' })).toBeVisible();
  await expect(page.getByText('package.json · 検査対象 0件 · 未確定 1件')).toBeVisible();
  await page.getByText('未確定の依存関係（検査対象外）1件').click();
  await expect(page.getByText('express: ^5.0.0')).toBeVisible();
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: '削除', exact: true }).click();
  await expect(page.getByRole('heading', { name: '外部決済サービス' })).toHaveCount(0);
});

for (const os of [
  { name: 'Windows Server', version: '2022', title: 'Microsoft Windows Server 2022', cpeName: 'cpe:2.3:o:microsoft:windows_server_2022:-:*:*:*:*:*:*:*' },
  { name: 'Ubuntu', version: '22.04', title: 'Canonical Ubuntu Linux 22.04 LTS', cpeName: 'cpe:2.3:o:canonical:ubuntu_linux:22.04:*:*:*:lts:*:*:*' },
]) {
  test(`manually register ${os.name} without a file`, async ({ page }) => {
    const products = [{ cpeNameId: '11111111-1111-4111-8111-111111111111', cpeName: os.cpeName, title: os.title, version: os.version }];
    const projects: unknown[] = [];
    await page.route('**/api/vulnerabilities', route => route.fulfill({ json: projects }));
    await page.route('**/api/vulnerabilities/os/products?*', route => {
      const url = new URL(route.request().url());
      expect(url.searchParams.get('name')).toBe(os.name);
      expect(url.searchParams.get('version')).toBe(os.version);
      return route.fulfill({ json: { products, total: 1, nextStartIndex: null } });
    });
    await page.route('**/api/vulnerabilities/os', route => {
      expect(route.request().postDataJSON()).toEqual({ name: '別サービス 本番OS', cpeNameId: products[0].cpeNameId });
      const project = { id: 'manual-test', name: '別サービス 本番OS', filename: 'OS（手動登録）', scanned_at: null, error: null, inventory: { os: products[0], packages: [], skipped: [] }, findings: [] };
      projects.push(project);
      return route.fulfill({ status: 201, json: project });
    });
    await page.goto('/app/?page=vulnerabilities');
    const form = page.getByRole('region', { name: 'OSを手動登録', exact: true });
    await form.getByLabel('OS監視の登録名').fill('別サービス 本番OS');
    await form.getByLabel('OS名', { exact: true }).fill(os.name);
    await form.getByLabel('OSバージョン').fill(os.version);
    await form.getByRole('button', { name: 'OS製品を検索' }).click();
    await form.getByLabel('OS製品', { exact: true }).selectOption(products[0].cpeNameId);
    await form.getByRole('button', { name: 'このOSを登録' }).click();
    await expect(page.getByRole('heading', { name: '別サービス 本番OS' })).toBeVisible();
    await expect(page.getByText(`OS（手動登録） · ${os.title}`, { exact: true })).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
}
