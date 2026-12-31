# 人物の編集と削除：API

APIは増やさず、今ある2つを変える。変わらないことは [登録のAPI](../person-registration/api.md) に書いてある。

| API | 変えること |
|---|---|
| `GET /api/people` | `status` が `active` の人物だけを返す。返すデータに `status` は入れない |
| `PUT /api/people/:id` | 本文に `status` を足す。登録、編集、削除のどれも、このAPIで送る |

## PUTの本文

```json
{
  "status": "deleted",
  "fullName": "見本 太郎",
  "sex": "male",
  "lifeStatus": "deceased",
  "birthDate": { "year": 1901, "month": null, "day": null },
  "deathDate": { "year": 1978, "month": 4, "day": null }
}
```

- 人物を読む処理は1か所にまとめ、そこで `status` が `active` の人物だけに絞る。
- `status` は必須で、`active` か `deleted`。登録の画面も `active` を送る。ないときと、ほかの値のときは400を返す。
- `status` の入力の定義（`packages/contracts`）にも、テーブルの定義と同じコメントを付ける。
- `deleted` のときも、ほかの項目をすべて送り、同じ入力の決まりで確かめる。
- 同じ削除を何回送っても、結果は同じで204を返す。
- 登録されていない `id` に `deleted` を送っても、エラーにしない。ほかの操作と同じUPSERTで、`status` が `deleted` の行を追加し、204を返す。画面の普通の操作では、ほぼ起きない。
- 削除済みの `id` に `active` を送ると、有効に戻る（[同時に編集したとき](basic-design.md#同時に編集したとき)）。

## 資料の名前と説明

`docs/api/people.md` は、コードに書いた名前と説明から作られる。`apps/api/src/modules/people/routes.ts` の `describeRoute` を、次のように直す。

| API | 名前 | 説明 |
|---|---|---|
| `GET /api/people` | 人物の一覧（変えない） | 削除した人物を除く全員を、登録の新しい順に返す。0件のときは空の配列を返す。 |
| `PUT /api/people/:id` | 人物の登録、編集、削除 | 1人分の完全な状態を受け取り、なければ追加し、あれば置き換える。削除は、`status` を `deleted` にして送る。ほかの人物には影響しない。 |
