# 監視 API

外部アプリからデータのみを取得する場合は、[専用の読み取り専用 API](integration-api.md) を利用できます。
管理 UI の「設定」→「外部連携 API」からキーを発行してください。

## 起動と設定

`nodejs/` で `npm install` → `npm start` を実行します。
起動時に既存 SQLite へ接続し、未適用マイグレーションを適用して監視を開始します。
DB の再作成や既存データのリセットは行いません。

`.env.example` を `.env` にコピーして必要な値を設定します。

| 環境変数 | 内容 |
| --- | --- |
| `NODE_PORT` | 待ち受けポート。既定 3000 |
| `SQLITE_PATH` | 既存 DB のパス。既定 `data/ez-service-monitor.sqlite`。相対パスは nodejs/ 基準 |
| `MONITOR_API_KEY` | 管理 API 用の秘密鍵。設定すると全管理リクエストに `Authorization: Bearer <秘密鍵>` が必要 |
| `PUBLIC_BASE_URL` | 発行する push URL の外部向けベース URL。GUI の公開 URL 設定が優先。両方未設定時は `http://localhost:<実ポート>` |

管理キー未設定時は管理 API をループバック接続に限定します。

公開 URL は管理画面の「設定」→「公開 URL 設定」でも変更できます。ホスト名と任意のポートまでを含む HTTP(S) URL を指定し、`/app/` などのパスは含めません。
保存後に発行・再発行する Push URL に反映します。既存の URL を自動書き換え・無効化しません。
再発行を行った場合はトークンが変わるため、送信元で利用する URL も更新してください。
待ち受けポート・DNS・HTTPS の設定は変更しません。

管理認証付き `GET /api/server-settings` で `{ publicBaseUrl, effectiveBaseUrl, source }` を取得でき、
`PUT /api/server-settings` に `{ "publicBaseUrl": "https://monitor.example.com" }` を送ると保存できます。
空文字を指定すると GUI の設定を削除します。`source` は `settings` / `environment` / `default` です。
外部アクセスやリバースプロキシ経由で使う場合は `MONITOR_API_KEY` を設定し、HTTPS を使用してください。
push URL 自体が認証情報です。作成時と再発行時だけ返し、DB にはトークンの SHA-256 ハッシュを保存します。
監視一覧や詳細から元の URL は取得できないので、必要なら再発行してください。
プロキシのアクセスログなどにも push URL を残さない設定にしてください。

## pull 監視の登録

PowerShell の例です。管理キーを使わないローカル接続では `$headers` から Authorization を除いてください。

```powershell
$base = 'http://localhost:3000'
$headers = @{ Authorization = 'Bearer YOUR_MONITOR_API_KEY' }
$body = @{
    name = 'Service A'
    check_type = 'pull'
    url = 'http://127.0.0.1:8080/health'
    interval = 60
    timeout_ms = 5000
    failure_threshold = 3
    recovery_threshold = 2
    check_items = @{ expected_status = 200; body_includes = 'OK' }
} | ConvertTo-Json -Depth 5
$monitor = Invoke-RestMethod "$base/api/monitors" -Method Post -Headers $headers -ContentType 'application/json' -Body $body
$monitor.uuid
```

`interval` は秒、`timeout_ms` はミリ秒です。pull は初回の実行機会から開始します。
既定の正常条件は HTTP 200～299 です。`check_items.expected_status` でステータスを指定し、
`body_includes` で本文の部分一致も指定できます。省略時の `check_items` は `{}` です。
`request_method`、`request_headers`（文字列値のオブジェクト）、`request_body`（文字列）も指定できます。
GET/HEAD に本文は指定できません。
HTTP リダイレクト、タイムアウト、通信失敗、64 KiB を超える応答本文は失敗として記録します。
応答本文自体は保存しません。任意のネットワークへの接続を伴うため、管理キーを渡す相手は監視管理者に限定してください。

## push 監視と専用 URL

```powershell
$body = @{
    name = 'Backup job'
    check_type = 'push'
    interval = 60
    failure_threshold = 3
    recovery_threshold = 2
} | ConvertTo-Json
$monitor = Invoke-RestMethod "$base/api/monitors" -Method Post -Headers $headers -ContentType 'application/json' -Body $body
$pushUrl = $monitor.push_url

# 監視対象側から interval より短い周期（例: 30秒）で送信
Invoke-RestMethod $pushUrl -Method Post -ContentType 'application/json' -Body '{"status":"up"}'

# 明示的な失敗報告
Invoke-RestMethod $pushUrl -Method Post -ContentType 'application/json' -Body '{"status":"down","message":"backup failed"}'
```

push には管理キーは不要です。本文を省略した POST も正常な heartbeat として受け取ります。
作成後または最後の受信・送信途絶判定から `interval` 秒以上経過すると失敗を1回記録します。
停止中の監視への push は 409 を返します。再開後は1 interval 分の猶予を与えます。
再発行すると以前の URL は直ちに無効になります。

```powershell
$id = $monitor.uuid
$newUrl = Invoke-RestMethod "$base/api/monitors/$id/push-url" -Method Post -Headers $headers
$pushUrl = $newUrl.push_url
```

## API 一覧

`/api/monitors` 配下は管理 API です。

| メソッド | パス | 動作 |
| --- | --- | --- |
| GET | `/api/monitors` | 設定と現在の状態を一覧取得 |
| POST | `/api/monitors` | 監視登録。push の場合は専用 URL も返す |
| GET | `/api/monitors/:id` | 設定・状態を取得 |
| PATCH | `/api/monitors/:id` | 部分変更。`{"enabled":false}` で停止、true で再開 |
| DELETE | `/api/monitors/:id` | 監視と関連する結果・状態・障害・トークンを削除 |
| POST | `/api/monitors/:id/run` | pull を手動で1回実行（停止中も可能。定期監視の停止状態は維持） |
| POST | `/api/monitors/:id/push-url` | push URL 再発行 |
| GET | `/api/monitors/:id/results?limit=100&offset=0` | 結果を新しい順に取得 |
| GET | `/api/monitors/:id/incidents?limit=100&offset=0` | 障害履歴を新しい順に取得 |
| GET | `/api/push/:token` | 正常 heartbeat のみ |
| POST | `/api/push/:token` | heartbeat・状態・JSON パラメータを受信 |

`limit` は1～1000。存在しない監視は404、不正な入力は400、認証エラーは401、
停止中の push・push の手動実行・実行重複・実行中の設定変更などは409を返します。
監視方式 `check_type` は作成後に変更できません。

## 状態と保存

- 初期状態は `unknown`。最初の成功で `up` になります。
- `failure_threshold` 回連続で失敗すると `down` にし、障害履歴を開始します。既定3回。
- `down` からは `recovery_threshold` 回連続成功で `up` に戻し、障害履歴を解決済みにします。既定2回。
- 各結果の `status` はその1回の成否です。現在の状態は `state.status` で確認してください。
- 結果と解決済み障害履歴は `retention_days` 日保存。既定30日、0は無期限。毎時削除を実行します。
- 再起動しても設定・状態・連続回数は DB から引き継ぎます。停止中のチェックを遡って実行することはありません。

既存の `health_check_list`、`health_check_results`、`health_check_state`、
`health_check_incidents`、`api_tokens` を使用します。追加スキーマ変更はありません。
構成は `router → handler → service → db` のままです。
HTTP(S) pull と HTTP push を提供し、管理 UI は `/app/` から利用できます。
メールなどの外部通知・ユーザー管理は未実装です。
スケジューラーは約1秒周期、pull の同時実行上限は8件です。負荷によって予定時刻より遅れる場合があります。
同一 DB を使う監視サーバーは1プロセスで運用してください。

## テスト

`npm test` で、一時 DB を使ってマイグレーション、HTTP 監視、タイムアウト、障害／復旧、
push の送信途絶、URL 再発行、認証、停止／再開、再起動後の継続、保存期限を検証します。
実 DB の内容はテストでは変更しません。

## JSON の抽出

`POST /api/monitors/preview` は監視登録と同じ入力を受け取り、設定したリクエストのレスポンスを
`{"json": ..., "response_code": 200}` で返します。管理 API の認証が必要です。履歴は保存しません。

`check_items.json_fields` に `[{"path":["stats","cpu"],"type":"number"}]` のような設定を渡せます。
`path` はキーの配列で、配列要素は `"0"` のように指定します。空配列はルート値を指します。
型は `number` / `string` / `boolean`、最大30項目です。文字列から数値への変換は行いません。
実行結果の `response_body` は選択した `{path,type,value}` の配列を JSON 文字列で保持します。
欠損・型不一致は value が null です。選択していないレスポンス値は保存しません。

## Push の GET / POST

専用 URL `GET /api/push/:token` は正常な heartbeat を1回記録します。クエリのパラメータは読み取りません。応答は `Cache-Control: no-store` です。
`POST /api/push/:token` は JSON オブジェクトを受け取ります（最大64 KiB）。`status` は省略時 up、down で異常を報告し、`message` に原因を指定できます。
追加のパラメータは任意のキーで指定できます。例：`{"status":"up","data":{"cpu":42.5,"text":"稼働中"}}`。
Push 監視の編集画面で「送信 JSON サンプル」を入力し、記録する項目・型・タイトルを選んで保存します。
選択した値だけを履歴に保存し、数値はグラフ、文字列はテキストとして表示します。GET はパラメータを記録しません。
既存の本文なし POST と status / message の報告も利用できます。GET・POST ともにトークンの失効・期限・停止状態の検証を行います。

## 警告・障害の段階判定

監視ごとに `warning_threshold`（0～100）、`failure_threshold`（1～100）、`recovery_threshold`（1～100）を設定できます。
例えば警告2・障害4なら、連続失敗2回で `state.status = "warning"`、4回で `"down"` になります。
警告は0で無効、障害しきい値を超える値にはできません。同じ値を指定した場合は障害を優先します。
API の警告既定値は0です。既存の監視もマイグレーションで0となり、従来の判定を維持します。

Pull の判定失敗・通信エラー、Push の down 報告・受信期限切れを失敗として数えます。
成功すると連続失敗回数をリセットします。警告・障害からの復旧には `recovery_threshold` 回の連続成功が必要です。
障害後に成功すると、連続成功回数が復旧しきい値に達するまでは警告に戻ります。復旧確認中に失敗すると再び障害に戻ります。
障害履歴は警告に戻っても未解決のまま維持し、正常復旧時に閉じます。再失敗による履歴の重複作成は行いません。
各実行結果の status は従来どおり up / down の成否です。警告は監視の現在状態です。
障害履歴は down への遷移で作成し、up への復旧で閉じます。警告だけでは障害履歴を作成しません。

## 復旧段階の回数設定と手動復旧

- `warning_return_threshold`：障害から警告に戻す連続成功回数（1～100、既定1）。
- `warning_hold_count`：警告に入った後、正常復旧するまでに最低限経由する判定回数（0～100、既定0）。警告に入った判定自体は数えず、その後の成功・失敗の判定を数えます。
- `relapse_threshold`：未解決の障害がある復旧確認中、再び障害に戻す連続失敗回数（1～100、既定1）。
- `recovery_threshold`：正常復旧に必要な連続成功回数（既存設定）。障害中からの連続成功も含めて数えます。

正常復旧には連続成功回数と警告の最小判定回数の両方を満たす必要があります。
例：警告戻り2回・警告経由3回・復旧3回の場合、障害後の成功2回で警告、その後3回の判定を経由し、連続成功条件も満たして正常になります。
警告経由0は最低滞在回数なしです。警告に戻る時点で復旧成功回数も満たしている場合は直接正常になります。
既存監視は警告戻り1・警告経由0・再障害1として従来の判定を維持します。

管理 API `POST /api/monitors/:id/recover` は手動で状態を up にし、失敗・成功・警告経由カウントを0にリセットします。
未解決の障害履歴を閉じ、`state.manually_recovered_at` に操作日時を保存します。
実行結果・最終実行時刻・最終成功時刻は変更せず、成功したリクエストを捏造しません。停止中でも利用できますが、監視の有効・停止設定は変更しません。
実行中の Pull 監視に対する手動復旧は409を返します。次回の監視は通常どおり判定されます。

## Pull の応答時間警告

`response_time_warning_ms` に0～300000の整数（ms）を指定します。0は無効で、既存監視も0を引き継ぎます。
HTTP リクエスト開始からレスポンス本文の読み取り完了までの時間を測定します。ICMP ping ではありません。
HTTP の判定条件が成功していても、応答時間が指定値を超えると現在状態を warning にします。同値は警告にしません。
遅延だけでは障害履歴を作らず、HTTP の実行結果は up のままです。連続失敗回数は増えません。
遅延中は正常復旧の連続成功回数をリセットし、応答時間がしきい値以下になった後、既存の復旧条件に従って正常へ戻します。
すでに down の場合は遅延した正常応答だけでは警告に戻さず、しきい値以下の応答で復旧確認を進めます。
HTTP エラー・タイムアウトは既存の失敗回数による判定を優先します。Push 監視で0以外を指定した場合は400です。
