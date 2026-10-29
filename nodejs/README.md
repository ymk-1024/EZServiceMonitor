# Node.js サーバー

Express + SQLite の監視 API です。HTTP(S) の定期 pull と、専用 URL で受け取る push に対応しています。
React / Emotion / TypeScript の管理 UI を備えています。
監視設定・状態・結果・障害履歴は既存の SQLite テーブルに保存します。

監視の登録方法と API の詳細は [監視 API の使い方](docs/monitor-api.md) を参照してください。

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
管理キーを設定している場合は、画面の「接続設定」から入力します。
UI は既存 API を使用し、DB の保存先やテーブル構成を変更しません。

画面の使い方・開発方法は [管理 UI](docs/ui.md) を参照してください。

`npm run dev` でも起動できます。既定のポートは `3000` です。
終了する場合は Ctrl+C を押します。

ポートを変更する場合は、起動前に環境変数 `NODE_PORT` を設定します。
Rust 側と同時に起動する場合も、異なるポートを指定してください。

```powershell
$env:NODE_PORT = "3001"
npm start
```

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
