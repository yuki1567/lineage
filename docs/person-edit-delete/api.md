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
- `deleted` のときも、ほかの項目をすべて送り、同じ入力の決まりで確かめる。
- 同じ削除を何回送っても、結果は同じで204を返す。
- 削除済みの `id` に `active` を送ると、有効に戻る（[同時に編集したとき](basic-design.md#同時に編集したとき)）。
