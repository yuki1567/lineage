# 人物の登録：API

| API | 内容 | 成功したとき |
|---|---|---|
| `GET /api/people` | 全員を、登録の新しい順に返す | 200。人物の配列。0件のときは空の配列 |
| `PUT /api/people/:id` | 1人分の完全な状態のデータを受け取り、UPSERTで書き込む。ほかの人物には影響しない | 204。中身は返さない |

## 人物のデータ

```json
{
  "id": "00000000-0000-4000-8000-000000000000",
  "fullName": "見本 太郎",
  "sex": "male",
  "lifeStatus": "deceased",
  "birthDate": { "year": 1901, "month": null, "day": null },
  "deathDate": { "year": 1978, "month": 4, "day": null }
}
```

- GETは、この形の配列を返す。PUTの本文は、`id` を除いた残りの項目をすべて送る。
- `sex` と `lifeStatus` の値は [database.md](database.md) と同じ。
- 日付は、分からない部分を `null` にする。日付全体がなければ、`birthDate`、`deathDate` を `null` にする。
- `:id` はUUIDv4。モーダルを開いたときに画面で作り、「登録」を押し直しても同じidで送る。

## 入力の誤り

入力の決まりは `packages/contracts` に書き、画面とAPIの両方で使う。誤りがあれば、APIは今ある共通の形（`invalid_input` と項目ごとの誤り）で400を返す。

- 氏名は、前後の空白を取り除いてから、1〜100文字かを確かめる。
- 日付の誤りは [requirements.md](requirements.md) の「日付の誤り」のとおり。年は1以上の整数とする。誤りの種類は、項目ごとの誤りの `format` で返す。`path` は `birthDate` か `deathDate` とする。
- 故人でないのに `deathDate` があれば、誤りとする。
- 未来の日付かどうかは、画面とAPIの両方が、日本時間の今日と比べて確かめる。分かっている部分だけで比べる。今日が2026年12月なら、「2026年12月」は登録でき、「2027年」は登録できない。
- UUIDv4でない `:id` は、誤りとする。
