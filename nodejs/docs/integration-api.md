# 外部アプリ向け読み取り専用 API (v1)

外部ダッシュボードや集計アプリから、監視一覧・現在の状態・実行結果・JSON 監視値・障害履歴を取得できます。
監視設定の追加・変更・削除・手動実行は許可しません。既存の管理 API `/api/monitors` はそのまま利用できます。

## キーを発行する

1. サーバーを更新して `nodejs/` で `npm install`、`npm start` を実行します。DB マイグレーションは自動適用されます。
2. 管理画面の「設定」→「外部連携 API」を開きます。管理キーが設定されている場合は、先に「接続設定」で入力します。
3. 利用するアプリ名を入力して「読み取り専用キーを発行」を押し、表示されたキーを控えます。
4. 外部アプリから `Authorization: Bearer <発行したキー>` を指定して取得します。

キーは発行時だけ返します。DB には SHA-256 ハッシュを保存し、元のキーは再表示できません。
アプリごとに別のキーを発行でき、不要なキーは設定画面から即時失効できます。キーはサーバー再起動後も有効です。
キーごとの監視対象制限・有効期限はなく、すべての監視データを取得できます。
管理用 `MONITOR_API_KEY` と読み取り専用キーは別の認証情報です。外部 API はローカル接続でも専用キーが必須です。

キーは URL に入れず、外部アプリのサーバー側で保管してください。ブラウザーに公開する JavaScript へ埋め込まないでください。
リモートアクセスには HTTPS を使用し、管理 API も外部から操作する場合は `MONITOR_API_KEY` を設定してください。
別オリジンの Web ページから直接呼ぶための CORS 許可は追加していません。外部アプリのバックエンドから呼び出せます。

## エンドポイント

| メソッド | パス | 内容 |
| --- | --- | --- |
| GET | `/api/v1/summary` | 全監視数・状態別件数 |
| GET | `/api/v1/monitors` | 監視一覧と現在の状態 |
| GET | `/api/v1/monitors/:id` | 1件の監視の概要と状態 |
| GET | `/api/v1/monitors/:id/state` | 1件の現在の状態 |
| GET | `/api/v1/monitors/:id/results` | 実行結果と JSON 監視値（新しい順） |
| GET | `/api/v1/monitors/:id/incidents` | 障害・復旧履歴（発生日時の新しい順） |

`id` は監視の `uuid` です。HTTP の HEAD も利用できます。書き込みメソッドは 405 を返します。
認証失敗・失効済みキーは 401、存在しない監視は 404、不正な検索条件は 400 です。
エラーは `{ "error": "説明" }`、レスポンスには `Cache-Control: no-store` を付けます。

### 一覧・履歴のページ分割

`limit`（1～1000、既定100）と `offset`（0以上、既定0）を指定できます。
一覧は作成日時・UUID順、履歴は日時・UUIDの降順です。
監視や履歴は随時更新されるため、ページをまたいだ取得は同一時点のスナップショットにはなりません。

監視一覧のみ `status=up|warning|down|unknown|paused`、`type=pull|push`、`q=<名前の部分一致・最大200文字>` で絞り込めます。
未対応のパラメータ・重複パラメータは 400 です。`total` は絞り込み後の総件数です。

```json
{
  "data": [],
  "pagination": { "total": 0, "limit": 100, "offset": 0, "has_more": false },
  "generated_at": "2026-11-02T00:00:00.000Z"
}
```

単一データと summary は `{ "data": {...}, "generated_at": "..." }` を返します。
`generated_at` は API 応答の生成日時です。監視の実行日時は `state.last_checked_at` や結果の `created_at` を確認してください。
日時は UTC の ISO 8601、応答時間 `response_time` はミリ秒、監視間隔 `interval` は秒です。

### 監視データ

```json
{
  "data": {
    "uuid": "monitor-uuid",
    "name": "Service A",
    "check_type": "pull",
    "interval": 60,
    "enabled": true,
    "created_at": "2026-11-02T00:00:00.000Z",
    "edited_at": "2026-11-02T00:00:00.000Z",
    "status": "up",
    "state": {
      "status": "up",
      "last_checked_at": "2026-11-02T00:01:00.000Z",
      "last_success_at": "2026-11-02T00:01:00.000Z",
      "last_failure_at": null,
      "response_time": 42,
      "response_code": 200,
      "consecutive_failures": 0,
      "consecutive_successes": 1,
      "manually_recovered_at": null
    }
  },
  "generated_at": "2026-11-02T00:01:05.000Z"
}
```

`status` は `up`（正常）、`warning`（警告）、`down`（障害）、`unknown`（確認待ち）、`paused`（停止）です。
停止中の最上位 `status` は `paused` になり、`state.status` は最後に記録した判定を保持します。
`state` は未作成時に null、未実行の日時・応答時間・HTTP コードも null になり得ます。
監視対象 URL、リクエストヘッダー・本文、判定条件、Push URL、Bot トークンは返しません。

summary は `{ "total": 5, "up": 1, "warning": 1, "down": 1, "unknown": 1, "paused": 1 }` の形式です。

### 実行結果・障害履歴

実行結果は `uuid`、`check_uuid`、`status`（各実行の `up` / `down`）、`response_time`、`response_code`、
`error_message`、`created_at`、`metrics` を返します。しきい値を反映した現在の状態は監視の `status` を参照してください。
`metrics` は保存済み JSON 監視値の配列です。例：`[{ "path": ["data", "cpu"], "type": "number", "value": 42.5 }]`。
監視対象に選択されていない JSON 項目や生の HTTP 応答本文は含みません。値が取得できない場合は value が null、項目未設定時は空配列です。

障害履歴は `uuid`、`check_uuid`、`started_at`、`resolved_at`、`cause` を返します。発生中は `resolved_at` が null です。
監視名・選択済み JSON 値・障害原因やエラーメッセージは連携先へ共有されます。
保存期間によって削除された結果・履歴は取得できません。

## 呼び出し例

```powershell
$base = 'https://monitor.example.com'
$headers = @{ Authorization = 'Bearer YOUR_READ_ONLY_KEY' }
$monitors = Invoke-RestMethod "$base/api/v1/monitors?status=down&limit=100" -Headers $headers
$monitors.data
$summary = Invoke-RestMethod "$base/api/v1/summary" -Headers $headers
$summary.data
```

Node.js での取得例（キーは外部アプリ側の環境変数に保存）:

```javascript
const base = process.env.MONITOR_BASE_URL;
const headers = { Authorization: `Bearer ${process.env.MONITOR_READ_KEY}` };
const response = await fetch(`${base}/api/v1/monitors?limit=100`, { headers });
if (!response.ok) throw new Error(`Monitor API: ${response.status}`);
const { data, pagination } = await response.json();
console.log(data, pagination);
```

## 管理者向けキー管理 API

以下は管理 API と同じ `MONITOR_API_KEY` 認証（未設定時はローカル限定）で操作します。読み取り専用キーでは管理できません。

| メソッド | パス | 内容 |
| --- | --- | --- |
| GET | `/api/integration-keys` | キー名・識別用接頭辞・発行日時・最終使用日時・失効日時の配列 |
| POST | `/api/integration-keys` | `{ "name": "外部アプリ名" }` で発行。201とキー情報・`token` を一度だけ返す |
| DELETE | `/api/integration-keys/:id` | 即時失効。204。再度失効しても204 |

名前は1～100文字です。キー一覧は完全なキーやハッシュを返しません。最終使用日時の書き込みは約1分間隔に抑えています。
