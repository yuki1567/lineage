# 環境変数

APIと画面の環境変数は、使うクラウドで管理する。`.env` は作らず、`compose.yaml` にも書かない。どの環境でも同じ値はコードに書く。

クラウドとやり取りする処理は、次の2つのファイルだけに置く。アプリを作るときに、使うクラウド用のものを入れる。

| ファイル | 役割 | ひな形での状態 |
|---|---|---|
| `scripts/env-source.mts` | 値を取る、登録する | 仮のファイル。上書きするまで、`docker compose up` は止まる |
| `.github/actions/login/action.yml` | CIと自動実装で、クラウドにログインする | ない。あるときだけ呼ばれる |

`login` は、入力 `login` にSecretの値を受け取り、認証情報を環境変数に入れるシェルのファイルを作って、その場所を `file` で返す。

ログイン、値の登録、権限、本番での渡し方は、[AWSでの環境変数](aws.md)を読む。

| 場面 | 値を渡すもの |
|---|---|
| 手元 | `scripts/env-provider.mts`（`docker compose up` が呼び、取った値をコンテナに渡す） |
| 本番 | クラウドの機能 |
| 通しのテスト、自動実装、CI | `scripts/test-env.mts`（`test` の値だけを取る。開発用と本番の値は渡さない） |

値は、環境（`development`、`worktree`、`test`、`production`）とサービス（`api`、`web`）ごとに分けて置く。

## 変数を足す

例：APIに `SESSION_SECRET` を足す。

1. `apps/api/src/config/server-env-schema.ts` の `serverEnvSchema` に、型と条件を足す。`web` の変数なら `apps/web/src/config/web-env-schema.ts` の `webEnvSchema` に足す。コードからは `process.env` ではなく、検証済みの `env` を使う。
2. `env.json` の `api` に `"SESSION_SECRET"` を足す。
3. 使う環境に値を登録する。通しのテストとCIのために、`test` にも登録する。[テスト用の値](#テスト用の値)に、置いてよい値の決まりがある。
4. 本番のコンテナにも渡す。

値がなければ `docker compose up` が失敗する。不正な値なら、APIが変数名だけを表示して起動に失敗する。

`env.json` の `api` の値は `api` と、DBを準備する `migrate` に、`web` の値は `web` にだけ渡る。**`web` には秘密の値を置かない。** Lintやテストを動かすコンテナでもあるため。

## テスト用の値

通しのテストとCIは、`test` の値を使う。**漏れても作り直せる、テスト専用の値だけを置く。** テストのコマンド、CI、自動実装のAIから読める。

- 秘密でなければ、`dummy` のような意味のない値にする。外部サービスのテスト用のキーなど、秘密の値は、暗号化して置く。改行は使えない。
- `DATABASE_URL` と `API_URL` は、動かす場所によって違うので置かない。`playwright.config.ts` とCIの設定で決める。ほかに変数がなければ、クラウドにはつながない。
- 手元では、`docker compose up` のときに `web` コンテナに渡る。値がなければ、起動か通しのテストが、足りない変数の名前を出して失敗する。
- `pnpm test` には渡らない。環境変数を使う処理は、テストの中で値を渡して確かめる。
- 値はすべてのPRで共有する。すでにある値を変えると、ほかのPRのテストにも効く。

## 手元で使う

Docker Compose 5.2.0以降とNode.js 26が必要。Docker Composeが古いと、`invalid response from plugin: rawsetenv` と出て止まる。

クラウドにログインしてから、起動する。

```sh
docker compose up -d
```

- 一番上のフォルダで実行する。下のフォルダからだと、スクリプトが見つからずに止まる。
- クラウドの認証情報はコンテナに渡らない。ログインが要るのは `up` のときだけで、`exec` や `restart` には要らない。
- 値を変えたときも、同じコマンドで起動し直す。
- ワークツリーでは、`worktree` に登録した値を使い、画面のポートを変える。DBはフォルダごとに分かれる。

  ```sh
  APP_ENV=worktree WEB_PORT=5174 docker compose up -d
  ```

## 自動実装で使う

自動実装のAIは、クラウドの権限を持たない。足すか変える環境変数を `.ai-env.json` に書き、PRを作った後に、別のジョブが `scripts/apply-env.mts` で `development` と `test` に反映する。結果はPRにコメントされる。反映すると、PRをマージする前に、次に手元で `docker compose up` したときから効く。

```json
[
  { "service": "api", "name": "SESSION_SECRET", "kind": "random", "test": "dummy" },
  { "service": "api", "name": "MAIL_FROM", "kind": "value", "value": "noreply@example.com", "test": "test@example.com" },
  { "service": "api", "name": "MAIL_API_KEY", "kind": "manual", "note": "メールサービスの管理画面で発行する", "test": "dummy" }
]
```

| `kind` | 使う場面 | 反映の動き |
|---|---|---|
| `value` | 秘密ではない値 | 追加するか、今の値を置き換える。値はPRにも載る |
| `random` | 自分で決めてよい秘密の値 | ランダムな値を作る。登録済みなら変えない |
| `manual` | 外部のサービスが発行する秘密の値 | 登録しない。`note` に取り方を書き、人が手元から登録する |

- `test` は、テスト用の値。変数を足すときは必ず書き、すでにある変数では、テスト用の値も変えるときだけ書く。PRにも載るので、秘密の値は書かない。登録される前の通しのテストでは、この値が使われる。
- コードと `env.json` も、[変数を足す](#変数を足す)の1と2のとおりに変える。`env.json` に足したのに一覧に書き忘れると、反映のジョブが失敗する。
- `worktree` には反映されない。ワークツリーで動かす前に、足した変数を手元から登録する。
- AIは、値の削除と、`worktree` と本番の値の変更はできない。

GitHubには、ログインに使う値を、次の名前のSecretで登録する。

| Secret | 使うもの | できること |
|---|---|---|
| `ENV_APPLY_LOGIN` | 自動実装で値を反映するジョブ | `development` と `test` の読み取り、追加、変更 |
| `ENV_TEST_LOGIN` | CIと、自動実装の準備 | `test` の読み取りだけ |

DependabotのPRは通常のSecretを読めないので、`ENV_TEST_LOGIN` はDependabot用にも登録する。フォークからのPRはログインできないので、接続先のほかに変数があると、CIが失敗する。

## 本番

イメージは `Dockerfile` から作る。ビルドに秘密の値は要らない。

```sh
docker build --target spa .
```

| 形 | `--target` | 渡す環境変数 | 届けるURL |
|---|---|---|---|
| SPA | `spa` | `DATABASE_URL` とAPIの値 | すべて |

どれも3000番のポートで動く。ロードバランサーのヘルスチェックには、APIは `/api/health` を指定する。DBの一時的な障害でコンテナが入れ替えられないように、DBは確かめない。JSの圧縮はしないので、CDNで行う。

コンテナの側では通信の相手を絞らないので、クラウドの設定で絞る。

| 受ける側 | 許可する相手 |
|---|---|
| ロードバランサー（443番） | 利用者。前にCDNを置くなら、CDNだけ |
| コンテナ（3000番） | ロードバランサーと、APIを直接呼ぶコンテナだけ |
| DB（5432番） | APIと、マイグレーションを動かすコンテナだけ |

- 秘密の値は、イメージに入れず、起動するときに渡す。
- DBのマイグレーションは、同じイメージのコマンドを `node packages/db/src/migrate.ts` に変えたコンテナで行う。`DATABASE_URL` だけを渡せばよい。
- 画面のファイルに入れた値は、誰でも見られる。公開してよい値だけを、ビルドに埋め込まず、`/config.json` のような配信時に差し替えるファイルで渡す。今は同じ場所の `/api` を使うため、設定はない。

## 権限

- 手元の利用者と自動実装には、本番の値を読み書きする権限を付けない。手元のAIエージェントは、利用者と同じ権限で動く。
- 手元のAIエージェントは、開発用の値を読み書きできる。`development`、`worktree`、`test` には、漏れても作り直せる値だけを置く。
