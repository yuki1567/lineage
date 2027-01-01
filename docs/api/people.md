## 人物の一覧

`GET /api/people`

削除した人物を除く全員を、登録の新しい順に返す。0件のときは空の配列を返す。

### リクエスト

なし

### レスポンス

200：人物の配列

| 項目 | 型 | 必須 | 説明 |
| --- | --- | --- | --- |
| [].id | uuid | ○ |  |
| [].fullName | string | ○ |  |
| [].sex | "male" \| "female" \| "unknown" | ○ |  |
| [].lifeStatus | "living" \| "deceased" \| "unknown" | ○ |  |
| [].birthDate | { year: integer \| null; month: integer \| null; day: integer \| null } \| null | ○ |  |
| [].deathDate | { year: integer \| null; month: integer \| null; day: integer \| null } \| null | ○ |  |

### エラー

なし

## 人物の登録、編集、削除

`PUT /api/people/{id}`

1人分の完全な状態を受け取り、なければ追加し、あれば置き換える。削除は、`status` を `deleted` にして送る。ほかの人物には影響しない。

### リクエスト

path

| 項目 | 型 | 必須 | バリデーション | 説明 |
| --- | --- | --- | --- | --- |
| id | uuid | ○ |  |  |

body

| 項目 | 型 | 必須 | バリデーション | 説明 |
| --- | --- | --- | --- | --- |
| status | "active" \| "deleted" | ○ |  |  |
| fullName | string | ○ | 1〜100文字 |  |
| sex | "male" \| "female" \| "unknown" | ○ |  |  |
| lifeStatus | "living" \| "deceased" \| "unknown" | ○ |  |  |
| birthDate | { year: integer \| null; month: integer \| null; day: integer \| null } \| null | ○ |  |  |
| deathDate | { year: integer \| null; month: integer \| null; day: integer \| null } \| null | ○ |  |  |

### レスポンス

204：書き込んだ

### エラー

| ステータス | 条件 | 内容 |
| --- | --- | --- |
| 400 | 入力の誤り | `{ code: "invalid_input"; fields?: FieldError[] }` |
