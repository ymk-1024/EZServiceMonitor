# EZServiceMonitor API

Rust + Axumによる最小限のWeb API雛形です。

## 起動

```powershell
cargo run
```

既定のアドレスは http://127.0.0.1:3000 です。Ctrl+Cで終了します。
変更する場合は環境変数を指定します。

```powershell
$env:BIND_ADDR = "127.0.0.1:8080"
cargo run
```

## API

| メソッド | パス | 内容 |
| --- | --- | --- |
| GET | `/health` | `{"status":"ok"}` を返す |
| POST | `/api/echo` | `{"message":"hello"}` を受け取り、そのまま返す |

未定義のパスは404と `{"error":"not_found"}` を返します。
不正なJSONや必須フィールドの欠落はAxumの標準エラー応答になります。
echoはサンプルAPIです。データの永続化はありません。

```powershell
Invoke-RestMethod http://127.0.0.1:3000/health
Invoke-RestMethod http://127.0.0.1:3000/api/echo -Method Post -ContentType 'application/json' -Body '{"message":"hello"}'
```

## 開発時の確認

```powershell
cargo fmt --check
cargo check
```

ルート定義とハンドラーは `src/main.rs` にあります。
