# Node.js サーバー

Express + SQLite の監視 API です。HTTP(S) の定期 pull と、専用 URL で受け取る push に対応しています。
React / Emotion / TypeScript の管理 UI を備えています。
監視設定・状態・結果・障害履歴は既存の SQLite テーブルに保存します。

監視の登録方法と API の詳細は [監視 API の使い方](docs/monitor-api.md) を参照してください。
外部アプリからのデータ取得は [読み取り専用 API](docs/integration-api.md) を参照してください。
「設定」→「外部連携 API」から専用キーの発行・失効ができます。

Rust 版と同じ起動確認 API を用意しています。

| メソッド | パス | 応答 |
| --- | --- | --- |
| GET | `/` | `Server is running`（テキスト） |
| GET | `/health` または `/health/` | SQLite 接続確認後に `OK`（テキスト）。DB エラー時は 503 |
| GET | `/api/v1.0` | 既存の起動確認 JSON |

ヘルスチェックは `router → handler → service → db` の構成で、既存 DB 接続を利用します。

## 起動

```powershell
cd nodejs
npm install
npm start
```

`npm start` は UI の型チェック・ビルド後にサーバーを起動します。
ブラウザーで **http://localhost:3000/app/** を開いてください。
初回は WebUI に初期ログイン設定が表示されます。起動ログの `Web UI setup code` と、12文字以上の新しいパスワードを入力してください。登録したパスワードのハッシュは SQLite に保存されます。
`WEB_UI_PASSWORD` を設定した場合は、その値をログインに使います。
外部の管理 API クライアントには `MONITOR_API_KEY` を使用します。
HTTPS のリバースプロキシ経由でログインする場合は、ブラウザーがアクセスしたオリジンの `Host` をサーバーに転送してください。
UI は既存 API を使用し、DB の保存先やテーブル構成を変更しません。

画面の使い方・開発方法は [管理 UI](docs/ui.md) を参照してください。

「設定」→「公開 URL 設定」で、外部に公開する URL（例: `https://monitor.example.com`）を変更できます。
保存した URL は新規発行・再発行する Push URL と、外部連携 API 欄の URL 表示へ即時反映します。
設定は DB に保存され、GUI の設定 → `PUBLIC_BASE_URL` → `http://localhost:<実ポート>` の順で優先します。
「環境変数・既定値に戻す」または空欄で保存すると GUI の設定を解除します。
パス・クエリ・認証情報を含まない HTTP(S) の URL を指定してください。
既存の Push URL は自動更新しません。再発行すると以前のトークンが無効になるため、送信元側も更新してください。
待ち受けアドレス・ポートや DNS・HTTPS・リバースプロキシの構成は、この設定では変更しません。

## Discord Bot

Bot は Node.js サーバーに内蔵されています。別プロセスや Bot 用の環境変数は不要です。

1. [Discord Developer Portal](https://discord.com/developers/applications) でアプリを作成し、Bot トークンを取得します。
2. 管理 UI の「設定」タブ内の「Discord Bot 設定」でトークンを入力し、「保存して接続」を押します。
3. 表示された招待リンクから Bot をサーバーに追加します。閲覧・メッセージ送信権限が必要です。
4. 「チャンネル一覧を更新」から通知先を選び、「通知先を保存」「テスト通知を送信」で確認します。

以後はアプリの起動時に自動接続します。Message Content Intent などの特権 Intent は不要です。
GUI に保存するのは Bot トークンのみで、Client ID・サーバー ID・チャンネル ID の手入力は不要です。
Discord 上での初回のアプリ作成・招待承認は必要です。

`/ez-status` は通知先サーバーの「サーバー管理」権限を持つユーザーが使用でき、
監視全体の件数・状態別の集計と最大15件の状態を本人にだけ表示します。
コマンドは接続時に登録され、Discord での反映に時間がかかる場合があります。
Gateway 接続を使うため、公開された Interactions Endpoint URL は不要です。
専用の Bot を使用し、Developer Portal の Interactions Endpoint URL は未設定にしてください。

通知先を保存した後の障害発生・復旧（手動復旧を含む）を通知します。
警告だけの変化は通知しません。通知は SQLite に送信待ちとして記録し、5秒ごとに送信・再試行します。
未送信分は再起動後にも処理します。送信直後・記録更新前にプロセスが終了した場合などは重複することがあります。
トークンの変更・設定削除・通知先変更時には、以前の未送信通知を破棄します。
同じ DB を利用するサーバーは1プロセスで稼働させてください。

Bot トークンは AES-256-GCM で暗号化して DB に保存し、API から返しません。
暗号鍵は DB の隣の `<DBファイル名>.discord-key` に保存します。
バックアップ・移行時は DB と鍵ファイルの両方を保持してください。
鍵ファイルと DB はサーバー実行ユーザーのみがアクセスできるようにしてください。
設定 API は、WebUI のログインセッションまたは外部クライアントの管理 API キーを使用します。
リモート接続には HTTPS を使用してください。

| メソッド | パス | 用途 |
| --- | --- | --- |
| GET | `/api/discord` | 接続状態・設定済み通知先・招待リンク |
| PUT | `/api/discord` | `{ "token": "..." }` で接続、または `{ "channelId": "..." }` で通知先保存 |
| GET | `/api/discord/channels` | 送信可能なチャンネル一覧 |
| POST | `/api/discord/test` | 保存済み通知先へテスト送信 |
| DELETE | `/api/discord` | 接続解除・トークンと通知先の削除 |

`npm run dev` でも起動できます。既定のポートは `3000` です。
終了する場合は Ctrl+C を押します。

ポートを変更する場合は、起動前に環境変数 `NODE_PORT` を設定します。
Rust 側と同時に起動する場合も、異なるポートを指定してください。

```powershell
$env:NODE_PORT = "3001"
npm start
```

## Windows 用ランタイム同梱版

Windows のビルド環境で `nodejs/` から `npm ci`、`npm run package:windows` を実行します。
ビルドに使った Node.js と同じアーキテクチャの配布フォルダーが `dist/EZServiceMonitor-win-<arch>-*/` に作られます。
ビルド時に Node.js のライセンスを公式リポジトリから取得します。

配布先へフォルダー全体をコピーし、`start.cmd` を実行してください。配布先で Node.js や npm のインストールは不要です。
起動後はブラウザーで **http://localhost:3000/app/** を開きます。
既定では配布フォルダー内の `data/` に SQLite データが作成されます。設定する場合は同じフォルダーに `.env` を置いてください。

## Linux 用ランタイム同梱版

配布先と同じ CPU アーキテクチャと互換性のある Linux 環境で、`nodejs/` から
`npm ci --ignore-scripts`、`npm run package:linux` を実行します。ビルドに使った Node.js と
Linux 用 SQLite ネイティブモジュールを含むフォルダーが `dist/EZServiceMonitor-linux-<arch>-*/` に作られます。
ビルド環境が glibc ベースの場合は、対応する glibc ベースの Linux に配布してください。

実行権限を保持してフォルダー全体をコピーし、配布先で `./start.sh` を実行します。
配布先で Node.js や npm のインストールは不要です。
管理画面は **http://localhost:3000/app/** です。既定では配布フォルダーの `data/` に SQLite データが作成されます。
設定する場合は配布フォルダーに `.env` を置いてください。

## 疎通確認

```powershell
Invoke-RestMethod http://localhost:3000/api/v1.0
```

`{"status":"running","message":"running"}` が返ります。

## SQLite

サーバー起動時に接続し、`nodejs/data/ez-service-monitor.sqlite` がなければ
保存先ディレクトリと DB ファイルを自動作成します。
続けて未適用のマイグレーションを適用し、完了してから HTTP サーバーを起動します。
初期化に失敗した場合は変更を取り消し、サーバーを起動せずエラー終了します。
WAL モードと外部キー制約を有効にしています。

設定を変更する場合は `.env.example` を `.env` にコピーして編集してください。
`SQLITE_PATH` は `nodejs/` 基準の相対パス、または絶対パスで指定できます。
DB ファイルは Git 管理対象外です。

DB を利用するモジュールでは、`src/db/index.mjs` のデフォルト export を import します。
サーバー終了時（Ctrl+C / SIGTERM）に接続を閉じます。

## マイグレーション

`nodejs/` で次のコマンドを実行します。未適用分は `npm start` / `npm run dev` の起動時に自動適用されます。

```powershell
npm run db:make -- create_services
```

`migrations/` に日時付きの `.up.sql` と `.down.sql` が作成されます。
up に変更内容、down にその変更を取り消す SQL を記載してください。
生成直後はコメントだけなので、SQL を記載してから適用してください。

例（テーブル定義は用途に合わせて変更してください）：

```sql
-- .up.sql
CREATE TABLE services (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL
);
```

```sql
-- .down.sql
DROP TABLE services;
```

```powershell
npm run db:status    # 適用状況
npm run db:migrate   # 未適用分をファイル名順ですべて適用
npm run db:rollback  # 最後に適用した1件を取り消す
```

取り消したマイグレーションも、次回サーバー起動時には再適用されます。

接続先はサーバーと共通で、`.env` または環境変数 `SQLITE_PATH` で指定します。
適用履歴は `schema_migrations` テーブルで管理します。
適用済みファイルの変更・削除や、履歴の途中へのファイル追加はエラーにします。
変更は新しいマイグレーションとして追加してください。

適用はコマンド全体で1つのトランザクションになり、失敗するとその実行分を取り消します。
SQL 内に `BEGIN`・`COMMIT`・`ROLLBACK` や、トランザクション内で実行できない
`VACUUM` などは書かないでください。取り消しでデータを削除する SQL を実行すると、
そのデータも削除されます。

```powershell
npm test
```

実際の `migrations/*.sql` だけを検証する場合：

```powershell
npm run test:sql
```

メモリ上の一時 DB で up/down のペア、全件適用、二重適用の防止、逆順の取り消し、
再適用後のスキーマ一致、外部キー・DB 整合性を確認します。
実際の DB ファイルには接続しません。SQL ファイルがない場合はスキップします。
業務上のデータ内容や個別の制約については、テーブル定義に応じたテストを追加してください。
