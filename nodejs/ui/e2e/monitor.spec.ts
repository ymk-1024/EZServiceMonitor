import { test, expect } from '@playwright/test';

const auth = { Authorization: 'Bearer ui-integration-key' };

test('管理キーで接続し pull/push の登録・履歴・編集・停止・削除を操作できる', async ({ page, request }) => {
  const browserErrors: string[] = [];
  page.on('pageerror', error => browserErrors.push(error.message));
  await page.goto('/app/');
  await page.getByRole('button', { name: '監視管理', exact: true }).click();
  await expect(page.getByRole('heading', { name: '監視管理', exact: true })).toBeVisible();
  await expect(page.getByText('API キーを確認してください。接続設定から入力できます。')).toBeVisible();
  await page.getByRole('button', { name: '接続設定を開く' }).click();
  await page.getByLabel('管理 API キー', { exact: true }).fill('wrong-key');
  await page.getByRole('button', { name: '接続する', exact: true }).click();
  await expect(page.getByText('API キーを確認してください。接続設定から入力できます。')).toBeVisible();
  await page.getByRole('button', { name: '接続設定を開く' }).click();
  await page.getByLabel('管理 API キー', { exact: true }).fill('ui-integration-key');
  await page.getByRole('button', { name: '接続する', exact: true }).click();
  await expect(page.getByRole('heading', { name: '最初の監視を追加しましょう' })).toBeVisible();
  await page.getByRole('button', { name: '監視を追加', exact: true }).first().click();
  let form = page.getByRole('dialog');
  await form.getByLabel('監視名', { exact: true }).fill('本番 API');
  await form.getByLabel('監視先 URL').fill('http://127.0.0.1:3187/health');
  await form.getByLabel('障害と判定する連続失敗回数').fill('1');
  await form.getByLabel('復旧と判定する連続成功回数').fill('1');
  await form.getByText('リクエスト・判定条件の詳細').click();
  await form.getByLabel('期待する HTTP ステータス').fill('200');
  await form.getByLabel('応答本文に含む文字列').fill('OK');
  await form.getByRole('button', { name: '監視を追加', exact: true }).click();
  await expect(form).not.toBeVisible();
  await expect(page.getByRole('button', { name: '本番 APIの詳細' })).toBeVisible();
  const detail = page.getByRole('region', { name: '監視の詳細' });
  await expect.poll(async () => {
    const response = await request.get('/api/monitors', { headers: auth });
    return (await response.json()).find((row: { name: string }) => row.name === '本番 API')?.state?.status;
  }).toBe('up');
  await page.getByRole('button', { name: '最新の状態に更新' }).click();
  await expect(detail.getByText('正常', { exact: true })).toBeVisible();
  await expect(detail.getByRole('img', { name: /応答時間/ })).toBeVisible();
  await detail.getByRole('button', { name: '手動実行' }).click();
  await expect(page.getByRole('status')).toContainText('監視を実行しました');
  await detail.getByRole('button', { name: '停止', exact: true }).click();
  await expect(detail.getByText('停止中', { exact: true })).toBeVisible();
  await expect(detail.getByRole('button', { name: '手動実行' })).toBeEnabled();
  const runResponse = page.waitForResponse(response => response.url().endsWith('/run') && response.request().method() === 'POST');
  await detail.getByRole('button', { name: '手動実行' }).click();
  expect((await runResponse).status()).toBe(200);
  await expect(detail.getByText('停止中', { exact: true })).toBeVisible();
  await expect(detail.getByRole('button', { name: '再開', exact: true })).toBeEnabled();


  await page.getByRole('button', { name: '監視を追加', exact: true }).first().click();
  form = page.getByRole('dialog');
  await form.getByRole('button', { name: /Push 監視/ }).click();
  await form.getByLabel('監視名', { exact: true }).fill('バックアップジョブ');
  await form.getByLabel('送信 JSON サンプル', { exact: true }).fill('{"data":{"count":5}}');
  await form.getByRole('button', { name: 'JSON から項目を選択', exact: true }).click();
  await form.getByRole('checkbox', { name: '$["data"]["count"] = 5', exact: true }).check();
  await form.getByLabel('$["data"]["count"] のタイトル', { exact: true }).fill('処理件数');

  await form.getByLabel('受信期限（秒）').fill('86400');
  await form.getByLabel('障害と判定する連続失敗回数').fill('1');
  await form.getByLabel('復旧と判定する連続成功回数').fill('1');
  await form.getByRole('button', { name: '監視を追加', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Push URL を発行しました' })).toBeVisible();
  const oldUrl = await page.getByLabel('専用 URL', { exact: true }).inputValue();
  await page.getByRole('button', { name: '控えたので閉じる' }).click();
  await request.post(oldUrl, { data: { status: 'down', message: 'backup failed', data: { count: 5 } } });
  await page.getByRole('button', { name: '最新の状態に更新' }).click();
  await expect(detail.getByText('障害', { exact: true })).toBeVisible();
  await expect(detail.getByRole('img', { name: '処理件数 の数値グラフ', exact: true })).toBeVisible();
  await detail.getByRole('tab', { name: '障害履歴' }).click();
  await expect(detail.getByText('backup failed', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /インシデント/ }).click();
  await expect(page.getByRole('table', { name: '障害履歴' })).toContainText('backup failed');
  await page.getByRole('button', { name: '監視管理', exact: true }).click();
  await detail.getByRole('button', { name: 'URL を再発行' }).click();
  await page.getByRole('button', { name: '再発行する', exact: true }).click();
  const newUrl = await page.getByLabel('専用 URL', { exact: true }).inputValue();
  expect(newUrl).not.toBe(oldUrl);
  expect((await request.post(oldUrl)).status()).toBe(401);
  expect((await request.post(newUrl, { data: { status: 'up' } })).status()).toBe(200);
  await page.getByRole('button', { name: '控えたので閉じる' }).click();
  await detail.getByRole('button', { name: '停止', exact: true }).click();
  await expect(detail.getByText('停止中', { exact: true })).toBeVisible();
  await detail.getByRole('button', { name: '再開', exact: true }).click();
  await expect(detail.getByRole('button', { name: '停止', exact: true })).toBeVisible();
  await detail.getByRole('button', { name: '監視を編集' }).click();
  form = page.getByRole('dialog');
  await form.getByLabel('監視名', { exact: true }).fill('夜間バックアップ');
  await form.getByRole('button', { name: '変更を保存' }).click();
  await expect(detail.getByRole('heading', { name: '夜間バックアップ' })).toBeVisible();
  await page.getByRole('textbox', { name: '監視を検索' }).fill('存在しない監視');
  await expect(page.getByText('条件に一致する監視がありません')).toBeVisible();
  await page.getByRole('button', { name: '絞り込みを解除' }).click();
  await page.getByRole('button', { name: 'PULL', exact: true }).click();
  await expect(page.getByRole('button', { name: '夜間バックアップの詳細' })).not.toBeVisible();
  await page.getByRole('button', { name: 'すべて', exact: true }).click();
  await detail.getByRole('button', { name: '監視を削除' }).click();
  await page.getByRole('button', { name: 'キャンセル', exact: true }).click();
  await expect(detail.getByRole('heading', { name: '夜間バックアップ' })).toBeVisible();
  await detail.getByRole('button', { name: '監視を削除' }).click();
  await page.getByRole('dialog').getByRole('button', { name: '監視を削除', exact: true }).click();
  await expect(page.getByRole('button', { name: '夜間バックアップの詳細' })).not.toBeVisible();
  expect(browserErrors).toEqual([]);
});

test('デスクトップとスマートフォンで状態を表示できる', async ({ page, request }, testInfo) => {
  const definitions = [
    { name: 'Production API', check_type: 'pull', url: 'http://127.0.0.1:3187/health' },
    { name: 'Web frontend', check_type: 'pull', url: 'http://127.0.0.1:3187/health' },
    { name: 'Daily backup', check_type: 'push', failure_threshold: 1 },
    { name: 'Batch worker', check_type: 'push', enabled: false },
  ];
  for (const body of definitions) {
    const response = await request.post('/api/monitors', { headers: auth, data: { interval: 86400, ...body } });
    expect(response.status()).toBe(201);
    const monitor = await response.json();
    if (body.name === 'Daily backup') await request.post(monitor.push_url, { data: { status: 'down', message: 'Scheduled job failed' } });
  }
  await page.goto('/app/');
  await page.getByRole('button', { name: '監視管理', exact: true }).click();
  await page.getByRole('button', { name: '接続設定を開く' }).click();
  await page.getByLabel('管理 API キー', { exact: true }).fill('ui-integration-key');
  await page.getByRole('button', { name: '接続する', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Production APIの詳細' })).toBeVisible();
  await expect.poll(async () => {
    const response = await request.get('/api/monitors', { headers: auth });
    const monitors = await response.json();
    return monitors.find((row: { name: string }) => row.name === 'Production API')?.state?.status;
  }).toBe('up');
  const data = await (await request.get('/api/monitors', { headers: auth })).json();
  const productionId = data.find((row: { name: string }) => row.name === 'Production API').uuid;
  for (let i = 0; i < 6; i++) {
    expect((await request.post(`/api/monitors/${productionId}/run`, { headers: auth })).status()).toBe(200);
  }
  await page.getByRole('button', { name: '最新の状態に更新' }).click();
  await page.getByRole('button', { name: 'Production APIの詳細' }).click();
  await expect(page.getByRole('region', { name: '監視の詳細' }).getByRole('heading', { name: 'Production API' })).toBeVisible();
  await expect(page.getByRole('region', { name: '監視の詳細' }).getByRole('img', { name: /応答時間/ })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('dashboard-desktop.png'), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole('heading', { name: '監視管理', exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole('button', { name: '監視を追加', exact: true }).first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  expect(await page.getByRole('dialog').evaluate(el => el.getBoundingClientRect().width <= window.innerWidth)).toBe(true);
  await page.getByRole('button', { name: '閉じる', exact: true }).click();
  await page.screenshot({ path: testInfo.outputPath('dashboard-mobile.png'), fullPage: true });
});


test('JSON の項目と型を選び、手動実行で値とグラフを表示できる', async ({ page }) => {
  await page.goto('/app/');
  await page.getByRole('button', { name: '監視管理', exact: true }).click();
  await page.getByRole('button', { name: '接続設定を開く' }).click();
  await page.getByLabel('管理 API キー', { exact: true }).fill('ui-integration-key');
  await page.getByRole('button', { name: '接続する', exact: true }).click();
  await page.getByRole('button', { name: '監視を追加', exact: true }).first().click();
  const form = page.getByRole('dialog');
  await form.getByLabel('監視名', { exact: true }).fill('JSON metrics');
  await form.getByLabel('監視先 URL').fill('http://127.0.0.1:3188/metrics');
  await form.getByLabel('保存後に監視を有効にする').uncheck();
  await form.getByRole('button', { name: 'JSON を取得して項目を選択' }).click();
  await form.getByRole('checkbox', { name: '$["stats"]["cpu"] = 42.5', exact: true }).check();
  await form.getByLabel('$["stats"]["cpu"] の型', { exact: true }).selectOption('number');
  await form.getByLabel('$["stats"]["cpu"] のタイトル', { exact: true }).fill('CPU 使用率');
  await form.getByRole('checkbox', { name: '$["ready"] = true', exact: true }).check();
  await form.getByLabel('$["ready"] の型', { exact: true }).selectOption('boolean');
  await form.getByRole('button', { name: '監視を追加', exact: true }).click();
  const detail = page.getByRole('region', { name: '監視の詳細' });
  await expect(detail.getByRole('heading', { name: 'JSON metrics' })).toBeVisible();
  await detail.getByRole('button', { name: '手動実行' }).click();
  await expect(detail.getByRole('img', { name: 'CPU 使用率 の数値グラフ', exact: true })).toBeVisible();
  await expect(detail.getByText('$["ready"]: true', { exact: true })).toBeVisible();
  await detail.getByRole('button', { name: '監視を編集' }).click();
  await expect(form.getByLabel('$["stats"]["cpu"] の型', { exact: true })).toHaveValue('number');
  await expect(form.getByLabel('$["stats"]["cpu"] のタイトル', { exact: true })).toHaveValue('CPU 使用率');
  await form.getByRole('button', { name: '閉じる', exact: true }).click();
});


test('カードを配置・サイズ変更して保存し、管理画面と切り替えられる', async ({ page, request }, testInfo) => {
  const response = await request.post('/api/monitors', { headers: auth, data: {
    name: 'カード用 API', url: 'http://127.0.0.1:3188/metrics', enabled: false,
    check_items: { json_fields: [{ path: ['stats', 'cpu'], type: 'number' }, { path: ['name'], type: 'string' }] },
  } });
  expect(response.status()).toBe(201);
  const monitor = await response.json();
  expect((await request.post(`/api/monitors/${monitor.uuid}/run`, { headers: auth })).status()).toBe(200);
  await page.goto('/app/');
  await expect(page.getByRole('heading', { name: '監視ダッシュボード' })).toBeVisible();
  await page.getByRole('button', { name: '接続設定を開く' }).click();
  await page.getByLabel('管理 API キー', { exact: true }).fill('ui-integration-key');
  await page.getByRole('button', { name: '接続する', exact: true }).click();
  await expect(page.getByRole('button', { name: 'カードを追加', exact: true })).toBeEnabled();
  async function add(kind: string, field?: string) {
    await page.getByRole('button', { name: 'カードを追加', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('表示する監視', { exact: true }).selectOption(monitor.uuid);
    await dialog.getByLabel('カードの内容', { exact: true }).selectOption(kind);
    if (field !== undefined) await dialog.getByLabel('JSON の項目', { exact: true }).selectOption(field);
    await dialog.getByRole('button', { name: '追加する', exact: true }).click();
  }
  await add('status');
  const status = page.getByRole('region', { name: 'カード用 API / 稼働状態', exact: true });
  await expect(status.getByText('停止中', { exact: true })).toBeVisible();
  const move = status.getByRole('button', { name: 'カード用 API のカードを移動', exact: true });
  await move.focus();
  await page.keyboard.press('ArrowDown');
  await expect(status).toHaveCSS('grid-row-start', '2');
  const handle = await move.boundingBox();
  if (!handle) throw new Error('Move handle missing');
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
  await page.mouse.down();
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2 + 288, { steps: 8 });
  await page.mouse.up();
  await expect(status).toHaveCSS('grid-row-start', '5');
  const resize = status.getByRole('button', { name: 'カード用 API のカードサイズを変更', exact: true });
  await resize.focus();
  await page.keyboard.press('ArrowRight');
  await expect(status).toHaveCSS('grid-column-end', 'span 5');
  await add('json', '0');
  await add('json', '1');
  await add('uptime');
  const uptime = page.getByRole('region', { name: 'カード用 API / 稼働の記録', exact: true });
  await expect(uptime.getByRole('img', { name: '直近1回の監視結果', exact: true })).toBeVisible();
  await expect(uptime.locator('span[title]')).toHaveCount(1);
  await expect(uptime.locator('span[title]')).toHaveAttribute('title', /成功/);
  await expect(page.getByRole('img', { name: '$["stats"]["cpu"] の数値グラフ', exact: true })).toBeVisible();
  await expect(page.getByLabel('$["name"] の文字列', { exact: true })).toHaveText('worker');
  await page.getByRole('button', { name: '配置を完了', exact: true }).click();
  await page.screenshot({ path: testInfo.outputPath('card-dashboard.png'), fullPage: true });
  await page.reload();
  await expect(page.getByRole('region', { name: 'カードダッシュボード' })).toBeVisible();
  await page.getByRole('button', { name: '接続設定を開く' }).click();
  await page.getByLabel('管理 API キー', { exact: true }).fill('ui-integration-key');
  await page.getByRole('button', { name: '接続する', exact: true }).click();
  await expect(status).toHaveCSS('grid-row-start', '5');
  await expect(status).toHaveCSS('grid-column-end', 'span 5');
  await expect(uptime.getByRole('img', { name: '直近1回の監視結果', exact: true })).toBeVisible();
  await status.getByRole('button', { name: '監視管理で開く', exact: true }).click();
  await expect(page.getByRole('heading', { name: '監視管理', exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: '監視の詳細' }).getByRole('heading', { name: 'カード用 API' })).toBeVisible();
  await page.getByRole('button', { name: '監視ダッシュボード', exact: true }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await expect(page.getByLabel('$["name"] の文字列', { exact: true })).toHaveText('worker');
  await page.screenshot({ path: testInfo.outputPath('card-dashboard-mobile.png'), fullPage: true });
  await page.getByRole('button', { name: '配置を編集', exact: true }).click();
  await status.getByRole('button', { name: 'カード用 API のカードを削除', exact: true }).click();
  await expect(status).not.toBeVisible();
  expect((await request.get(`/api/monitors/${monitor.uuid}`, { headers: auth })).status()).toBe(200);
});


test('監視ごとの警告・障害しきい値を設定し、警告を絞り込める', async ({ page, request }) => {
  await page.goto('/app/');
  await page.getByRole('button', { name: '監視管理', exact: true }).click();
  await page.getByRole('button', { name: '接続設定を開く' }).click();
  await page.getByLabel('管理 API キー', { exact: true }).fill('ui-integration-key');
  await page.getByRole('button', { name: '接続する', exact: true }).click();
  await page.getByRole('button', { name: '監視を追加', exact: true }).first().click();
  const form = page.getByRole('dialog');
  await form.getByRole('button', { name: '↑ Push 監視', exact: true }).click();
  await form.getByLabel('監視名', { exact: true }).fill('段階的な障害判定');
  await form.getByLabel('警告と判定する連続失敗回数（0：無効）', { exact: true }).fill('2');
  await form.getByLabel('障害と判定する連続失敗回数', { exact: true }).fill('4');
  await form.getByLabel('障害から警告に戻す連続成功回数', { exact: true }).fill('2');
  await form.getByLabel('警告を経由する最小判定回数', { exact: true }).fill('3');
  await form.getByLabel('復旧確認中に障害に戻す連続失敗回数', { exact: true }).fill('2');

  await form.getByLabel('受信期限（秒）', { exact: true }).fill('86400');
  await form.getByRole('button', { name: '監視を追加', exact: true }).click();
  const pushUrl = await page.getByLabel('専用 URL', { exact: true }).inputValue();
  await page.getByRole('button', { name: '控えたので閉じる' }).click();
  for (let i = 0; i < 2; i++) expect((await request.post(pushUrl, { data: { status: 'down' } })).status()).toBe(200);
  await page.getByRole('button', { name: '最新の状態に更新' }).click();
  const detail = page.getByRole('region', { name: '監視の詳細' });
  await expect(detail.getByText('警告', { exact: true })).toBeVisible();
  await page.getByLabel('状態で絞り込み', { exact: true }).selectOption('warning');
  await expect(page.getByRole('table', { name: '監視一覧' })).toContainText('段階的な障害判定');
  await detail.getByRole('button', { name: '監視を編集' }).click();
  await expect(form.getByLabel('警告と判定する連続失敗回数（0：無効）', { exact: true })).toHaveValue('2');
  await expect(form.getByLabel('障害と判定する連続失敗回数', { exact: true })).toHaveValue('4');
  await expect(form.getByLabel('障害から警告に戻す連続成功回数', { exact: true })).toHaveValue('2');
  await expect(form.getByLabel('警告を経由する最小判定回数', { exact: true })).toHaveValue('3');
  await expect(form.getByLabel('復旧確認中に障害に戻す連続失敗回数', { exact: true })).toHaveValue('2');

  await form.getByRole('button', { name: '閉じる', exact: true }).click();
  for (let i = 0; i < 2; i++) await request.post(pushUrl, { data: { status: 'down' } });
  await page.getByRole('button', { name: '最新の状態に更新' }).click();
  await expect(detail.getByText('障害', { exact: true })).toBeVisible();
  await detail.getByRole('button', { name: '手動復旧', exact: true }).click();
  await expect(detail.getByText('正常', { exact: true })).toBeVisible();
  await expect(detail.getByRole('button', { name: '手動復旧', exact: true })).toBeDisabled();
});


test('同種の数値・稼働記録・応答時間グラフを同じカードにまとめて保存できる', async ({ page, request }, testInfo) => {
  const ids: string[] = [];
  for (const name of ['比較 A', '比較 B']) {
    const created = await request.post('/api/monitors', { headers: auth, data: { name, check_type: 'push', interval: 86400,
      check_items: { json_fields: [{ path: ['cpu'], type: 'number', title: 'CPU' }, { path: ['memory'], type: 'number', title: 'メモリ' }, { path: ['text'], type: 'string', title: 'メッセージ' }] } } });
    const monitor = await created.json(); ids.push(monitor.uuid);
    await request.post(monitor.push_url, { data: { cpu: 10, memory: 20, text: 'ok' } });
    await request.post(monitor.push_url, { data: { status: 'down', cpu: 15, memory: 25 } });
  }
  const pulls: string[] = [];
  for (const name of ['比較 Pull A', '比較 Pull B']) {
    const created = await request.post('/api/monitors', { headers: auth, data: { name, url: 'http://127.0.0.1:3187/health', enabled: false } });
    const monitor = await created.json(); pulls.push(monitor.uuid);
    await request.post(`/api/monitors/${monitor.uuid}/run`, { headers: auth });
  }
  await page.goto('/app/');
  await page.getByRole('button', { name: '接続設定を開く' }).click();
  await page.getByLabel('管理 API キー', { exact: true }).fill('ui-integration-key');
  await page.getByRole('button', { name: '接続する', exact: true }).click();
  async function add(monitorId: string, kind: string, extra: string) {
    await page.getByRole('button', { name: 'カードを追加', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('表示する監視', { exact: true }).selectOption(monitorId);
    await dialog.getByLabel('カードの内容', { exact: true }).selectOption(kind);
    await dialog.getByRole('checkbox', { name: extra, exact: true }).check();
    if (kind === 'json') await expect(dialog.getByRole('checkbox', { name: '比較 B / メッセージ', exact: true })).toHaveCount(0);
    await dialog.getByRole('button', { name: '追加する', exact: true }).click();
  }
  await add(ids[0], 'json', '比較 B / CPU');
  const numeric = page.getByRole('region', { name: /^数値グラフ（2系列）/ });
  await expect(numeric.getByRole('img', { name: '2系列の数値グラフ', exact: true })).toBeVisible();
  await expect(numeric.getByRole('img', { name: '2系列の数値グラフ', exact: true }).locator('path')).toHaveCount(2);
  await numeric.getByRole('button', { name: '数値グラフ（2系列） のカード内容を編集', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('checkbox', { name: '比較 B / CPU', exact: true }).uncheck();
  await dialog.getByRole('checkbox', { name: '比較 A / メモリ', exact: true }).check();
  await dialog.getByRole('button', { name: '変更を保存', exact: true }).click();
  await expect(numeric.locator('svg g[aria-label="比較 A / メモリ"]')).toHaveCount(1);
  await add(ids[0], 'uptime', '比較 B');
  const uptime = page.getByRole('region', { name: /^稼働の記録（2系列）/ });
  await expect(uptime.getByRole('img', { name: '直近2回の監視結果', exact: true })).toHaveCount(2);
  await add(pulls[0], 'response', '比較 Pull B');
  await expect(page.getByRole('img', { name: '2系列の応答時間グラフ', exact: true })).toBeVisible();
  await page.getByRole('button', { name: '配置を完了', exact: true }).click();
  await page.screenshot({ path: testInfo.outputPath('grouped-graphs.png'), fullPage: true });
  await page.reload();
  await page.getByRole('button', { name: '接続設定を開く' }).click();
  await page.getByLabel('管理 API キー', { exact: true }).fill('ui-integration-key');
  await page.getByRole('button', { name: '接続する', exact: true }).click();
  await expect(numeric.getByRole('img', { name: '2系列の数値グラフ', exact: true })).toBeVisible();
  await expect(numeric.locator('svg g[aria-label="比較 A / メモリ"]')).toHaveCount(1);
  await expect(uptime.getByRole('img', { name: '直近2回の監視結果', exact: true })).toHaveCount(2);
});


test('Pull の応答時間しきい値を設定し、HTTP 成功でも警告にできる', async ({ page, request }) => {
  await page.goto('/app/');
  await page.getByRole('button', { name: '監視管理', exact: true }).click();
  await page.getByRole('button', { name: '接続設定を開く' }).click();
  await page.getByLabel('管理 API キー', { exact: true }).fill('ui-integration-key');
  await page.getByRole('button', { name: '接続する', exact: true }).click();
  await page.getByRole('button', { name: '監視を追加', exact: true }).first().click();
  const form = page.getByRole('dialog');
  await form.getByLabel('監視名', { exact: true }).fill('応答遅延の警告');
  await form.getByLabel('監視先 URL', { exact: true }).fill('http://127.0.0.1:3188/slow-metrics');
  await form.getByLabel('実行間隔（秒）', { exact: true }).fill('86400');
  await form.getByLabel('応答時間の警告しきい値（ms・0：無効）', { exact: true }).fill('1');
  await form.getByLabel('復旧と判定する連続成功回数', { exact: true }).fill('1');
  await form.getByRole('button', { name: '監視を追加', exact: true }).click();
  await expect.poll(async () => {
    const monitors = await (await request.get('/api/monitors', { headers: auth })).json();
    return monitors.find((row: { name: string }) => row.name === '応答遅延の警告')?.state?.status;
  }).toBe('warning');
  await page.getByRole('button', { name: '最新の状態に更新' }).click();
  const detail = page.getByRole('region', { name: '監視の詳細' });
  await expect(detail.getByText('警告', { exact: true })).toBeVisible();
  await expect(detail.getByText('HTTP 200', { exact: true })).toBeVisible();
  await detail.getByRole('button', { name: '監視を編集' }).click();
  await expect(form.getByLabel('応答時間の警告しきい値（ms・0：無効）', { exact: true })).toHaveValue('1');
  await form.getByLabel('応答時間の警告しきい値（ms・0：無効）', { exact: true }).fill('0');
  await form.getByRole('button', { name: '変更を保存', exact: true }).click();
  await expect(detail.getByRole('button', { name: '手動実行', exact: true })).toBeEnabled();
  await detail.getByRole('button', { name: '手動実行', exact: true }).click();
  await expect(detail.getByText('正常', { exact: true })).toBeVisible();
});


test('URL から画面を復元し、戻る・進むでタブやダイアログをたどれる', async ({ page, request }) => {
  const created = await request.post('/api/monitors', { headers: auth, data: { name: '履歴ナビゲーション', check_type: 'push', interval: 86400 } });
  const monitor = await created.json();
  await page.goto(`/app/?page=monitors&monitor=${monitor.uuid}&tab=settings&type=push&q=履歴`);
  await page.getByRole('button', { name: '接続設定を開く' }).click();
  expect(new URL(page.url()).searchParams.get('connection')).toBe('1');
  await page.getByLabel('管理 API キー', { exact: true }).fill('ui-integration-key');
  await page.getByRole('button', { name: '接続する', exact: true }).click();
  const detail = page.getByRole('region', { name: '監視の詳細' });
  await expect(detail.getByRole('heading', { name: '履歴ナビゲーション' })).toBeVisible();
  await expect(detail.getByRole('tab', { name: '設定', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByLabel('監視を検索')).toHaveValue('履歴');
  await detail.getByRole('tab', { name: '実行結果', exact: true }).click();
  await expect(page).not.toHaveURL(/tab=settings/);
  await page.goBack();
  await expect(detail.getByRole('tab', { name: '設定', exact: true })).toHaveAttribute('aria-selected', 'true');
  await page.goForward();
  await expect(detail.getByRole('tab', { name: '実行結果', exact: true })).toHaveAttribute('aria-selected', 'true');
  await detail.getByRole('button', { name: '監視を編集', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`edit=${monitor.uuid}`));
  await expect(page.getByRole('dialog', { name: '監視を編集', exact: true })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.goForward();
  await expect(page.getByRole('dialog', { name: '監視を編集', exact: true })).toBeVisible();
  await page.getByRole('button', { name: '閉じる', exact: true }).click();
  let recoverRequests = 0;
  page.on('request', req => { if (req.method() === 'POST' && req.url().endsWith('/recover')) recoverRequests++; });
  await detail.getByRole('button', { name: '手動復旧', exact: true }).click();
  await expect(detail.getByText('正常', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '監視ダッシュボード', exact: true }).click();
  await expect(page.getByRole('heading', { name: '監視ダッシュボード' })).toBeVisible();
  await page.goBack();
  await expect(detail.getByRole('heading', { name: '履歴ナビゲーション' })).toBeVisible();
  await page.goForward();
  await expect(page.getByRole('heading', { name: '監視ダッシュボード' })).toBeVisible();
  expect(recoverRequests).toBe(1);
  await page.getByRole('button', { name: 'カードを追加', exact: true }).click();
  await expect(page).toHaveURL(/card-dialog=1/);
  await page.getByLabel('表示する監視', { exact: true }).selectOption(monitor.uuid);
  const beforeKind = page.url();
  await page.getByLabel('カードの内容', { exact: true }).selectOption('uptime');
  await expect(page).toHaveURL(/card-kind=uptime/);
  await page.goBack();
  await expect(page).toHaveURL(beforeKind);
  await expect(page.getByLabel('カードの内容', { exact: true })).toHaveValue('status');
  await page.goForward();
  await expect(page.getByLabel('カードの内容', { exact: true })).toHaveValue('uptime');
  await page.reload();
  await expect(page.getByRole('dialog', { name: 'ダッシュボードにカードを追加' })).toBeVisible();
  await expect(page.getByLabel('カードの内容', { exact: true })).toHaveValue('uptime');
  expect(page.url()).not.toContain('ui-integration-key');
  expect(page.url()).not.toContain(new URL(monitor.push_url).pathname.split('/').at(-1)!);
});
