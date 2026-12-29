# 人物の登録：DB

## people（人物）

| 列 | 型 | 空 | 内容 |
|---|---|---|---|
| `id` | `uuid`、主キー | 不可 | 画面で作ったUUIDv4 |
| `full_name` | `text` | 不可 | 氏名 |
| `sex` | `ENUM sex` | 不可 | `male`（男性）、`female`（女性）、`unknown`（不明） |
| `life_status` | `ENUM life_status` | 不可 | `living`（存命）、`deceased`（故人）、`unknown`（不明） |
| `birth_year`、`birth_month`、`birth_day` | `smallint` | 可 | 生年月日。分からない部分は空にする |
| `death_year`、`death_month`、`death_day` | `smallint` | 可 | 没年月日。分からない部分は空にする |
| `created_at` | `timestamptz`、初期値は今の日時 | 不可 | 登録した日時。UPSERTで置き換えるときは変えない |
| `updated_at` | `timestamptz`、初期値は今の日時 | 不可 | 最後に書き込んだ日時。UPSERTのたびに今の日時にする。画面には出さない |

氏名の長さや日付の組み合わせなど、業務の決まりは `CHECK` 制約にせず、APIで確かめる。

一覧は `created_at` の新しい順に並べる。同じ日時のときは `id` の順にする。開発用のデータは作らない。
