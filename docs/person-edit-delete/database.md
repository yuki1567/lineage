# 人物の編集と削除：DB

## people（人物）

次の列を足す。

| 列 | 型 | 空 | 内容 |
|---|---|---|---|
| `status` | `ENUM person_status`、初期値は `active` | 不可 | `active`（有効）、`deleted`（削除済み） |

- 初期値は、登録済みの人物を有効として引き継ぐために付ける。
- 登録データの状態を表し、存命状況の `life_status` とは別のもの。取り違えないように、テーブルの定義に「登録データの状態。存命状況は `lifeStatus`」とコメントを付ける。
- 削除しても行は消さない。`status` を `deleted` にし、`updated_at` を今の日時にする。`created_at` は変えない。
