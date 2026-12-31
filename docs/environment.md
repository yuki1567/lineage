# 環境変数

APIと画面の環境変数は、AWS SSM Parameter Storeで管理する。`.env` は作らず、`compose.yaml` にも書かない。どの環境でも同じ値はコードに書く。

| 場面 | 値を渡すもの |
|---|---|
| 手元 | `scripts/env-provider.mts`（`docker compose up` が呼び、AWS CLIで取った値をコンテナに渡す） |
| 本番 | ECSのタスク定義の `secrets` |
| 通しのテスト、自動実装、CI | `scripts/test-env.mts`（SSMの `test` の値だけを取る。開発用と本番の値は渡さない） |

SSMでの名前は `/<アプリ>/<環境>/<サービス>/<変数名>`。アプリは `package.json` の `name`、環境は `development`、`worktree`、`test`、`production`。秘密の値はSecureStringにする。

## 変数を足す

例：APIに `SESSION_SECRET` を足す。

1. `apps/api/src/config/server-env-schema.ts` の `serverEnvSchema` に、型と条件を足す。`web` の変数なら `apps/web/src/config/web-env-schema.ts` の `webEnvSchema` に足す。コードからは `process.env` ではなく、検証済みの `env` を使う。
2. `env.json` の `api` に `"SESSION_SECRET"` を足す。
3. 使う環境のSSMに登録する。`production` はAWSの画面で、ほかは手元からも登録できる。次のようにすると、値が画面にもコマンドの履歴にも残らない。

   ```sh
   printf '値: '; read -rs value; echo
   printf %s "$value" | aws ssm put-parameter --profile <アプリ>-dev --type SecureString \
     --name /<アプリ>/development/api/SESSION_SECRET --value file:///dev/stdin; unset value
   ```

   通しのテストとCIのために、`/<アプリ>/test/api/SESSION_SECRET` にも登録する。[テスト用の値](#テスト用の値)に、置いてよい値の決まりがある。

   値を変えるときは `--overwrite` を付ける。消すときは `aws ssm delete-parameter --profile <アプリ>-dev --name <名前>` を使う。
4. 本番のタスク定義の `secrets` に足す。

SSMに値がなければ `docker compose up` が失敗する。不正な値なら、APIが変数名だけを表示して起動に失敗する。

`env.json` の `api` の値は `api` と、DBを準備する `migrate` に、`web` の値は `web` にだけ渡る。**`web` には秘密の値を置かない。** Lintやテストを動かすコンテナでもあるため。

## テスト用の値

通しのテストとCIは、SSMの `test` の値を使う。**漏れても作り直せる、テスト専用の値だけを置く。** テストのコマンド、CI、自動実装のAIから読める。

- 秘密でなければ、`dummy` のような意味のない値にする。外部サービスのテスト用のキーなど、秘密の値はSecureStringにする。改行は使えない。
- `DATABASE_URL` と `API_URL` は、動かす場所によって違うので置かない。`playwright.config.ts` とCIの設定で決める。ほかに変数がなければ、AWSにはつながない。
- 手元では、`docker compose up` のときに `web` コンテナに渡る。値がなければ、起動か通しのテストが、足りない変数の名前を出して失敗する。
- `pnpm test` には渡らない。環境変数を使う処理は、テストの中で値を渡して確かめる。
- 値はすべてのPRで共有する。すでにある値を変えると、ほかのPRのテストにも効く。

## 手元で使う

Docker Compose 5.2.0以降、Node.js 26、AWS CLIが必要。Docker Composeが古いと、`invalid response from plugin: rawsetenv` と出て止まる。

最初に1回だけ、パソコンにプロファイルを作る。管理者に[許可セットを割り当てて](#開発者に割り当てる)もらい、伝えられたSSO start URLとSSO regionを入力し、ロールに `<アプリ>-dev` を選ぶ。client regionには `ap-northeast-1` を入れる。

```sh
aws configure sso --profile <アプリ>-dev
```

起動する。ログインの期限が切れていたら、先に `aws sso login` を実行する。

```sh
aws sso login --profile <アプリ>-dev
docker compose up -d
```

- 一番上のフォルダで実行する。下のフォルダからだと、スクリプトが見つからずに止まる。
- AWSの認証情報はコンテナに渡らない。AWSへのログインが要るのは `up` のときだけで、`exec` や `restart` には要らない。
- プロファイルは `<アプリ>-dev` を使う。別の名前にするなら `AWS_PROFILE` で指定する。
- 値を変えたときも、同じコマンドで起動し直す。
- ワークツリーでは、SSMの `worktree` に登録した値を使い、画面のポートを変える。DBはフォルダごとに分かれる。

  ```sh
  APP_ENV=worktree WEB_PORT=5174 docker compose up -d
  ```

## AWSの準備

AWSの管理者が、ひな形でコマンドを表示し、CloudShellに貼って行う。どちらも何度貼ってもよい。

### アプリごとに1回

手元用の値だけを読み書きできる許可セット `<アプリ>-dev` を作り、次の値を登録する。登録済みの値は変えない。

```sh
node scripts/setup-aws.mts <アプリ>
```

| 名前（`worktree` も同じ） | 値 |
|---|---|
| `/<アプリ>/development/api/DATABASE_URL` | `postgres://app@db:5432/app` |
| `/<アプリ>/development/web/API_URL` | `http://api:3000` |

### 開発者に割り当てる

開発者ごとに1回、SSOの利用者名を指定して行う。アプリを作った人にも必要。最後に表示される値を、その開発者に伝える。

```sh
node scripts/setup-aws.mts <アプリ> --user <SSOの利用者名>
```

## 自動実装で使う

自動実装のAIは、AWSの権限を持たない。足すか変える環境変数を `.ai-env.json` に書き、PRを作った後に、別のジョブが `scripts/apply-env.mts` で `development` と `test` に反映する。結果はPRにコメントされる。反映すると、PRをマージする前に、次に手元で `docker compose up` したときから効く。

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
| `manual` | 外部のサービスが発行する秘密の値 | 登録しない。`note` に取り方を書き、人が[手元から登録する](#変数を足す) |

- `test` は、テスト用の値。変数を足すときは必ず書き、すでにある変数では、テスト用の値も変えるときだけ書く。PRにも載るので、秘密の値は書かない。AWSに入る前の通しのテストでは、この値が使われる。
- コードと `env.json` も、[変数を足す](#変数を足す)の1と2のとおりに変える。`env.json` に足したのに一覧に書き忘れると、反映のジョブが失敗する。
- `worktree` には反映されない。ワークツリーで動かす前に、足した変数を[手元から登録する](#変数を足す)。
- 前の値は、SSMの履歴に残る。AIは、値の削除と、`worktree` と本番の値の変更はできない。

準備は、GitHubにリポジトリを作った後に行う。

1. ひな形で次を実行し、表示されたコマンドをCloudShellに貼る。権限ができる。

   ```sh
   node scripts/setup-aws.mts <アプリ> --repo <所有者>/<リポジトリ>
   ```

2. 表示される2つのロールと、リージョンを、GitHubに登録する。ロールはアカウントIDを含むので、公開ログで隠れるSecretに入れる。リージョンは、ロールの後に登録する。先に入れると、ロールがないためCIが失敗する。

   ```sh
   gh secret set AI_AWS_ROLE
   gh secret set AI_AWS_TEST_ROLE
   gh secret set AI_AWS_TEST_ROLE --app dependabot
   gh variable set AI_AWS_REGION
   ```

   | ロール | 使うもの | できること |
   |---|---|---|
   | `AI_AWS_ROLE` | 自動実装で値を反映するジョブ | `development` と `test` の読み取り、追加、変更 |
   | `AI_AWS_TEST_ROLE` | CIと、自動実装の準備 | `test` の読み取りだけ |

   DependabotのPRは通常のSecretを読めないので、`AI_AWS_TEST_ROLE` は両方に入れる。フォークからのPRはAWSにログインできないので、CIが失敗する。

## 本番

イメージは `Dockerfile` から作る。ビルドに秘密の値は要らない。

```sh
docker build --target spa .
```

| 形 | `--target` | 渡す環境変数 | 届けるURL |
|---|---|---|---|
| SPA | `spa` | `DATABASE_URL` とAPIの値 | すべて |

どれも3000番のポートで動く。ロードバランサーのヘルスチェックには、APIは `/api/health` を指定する。DBの一時的な障害でコンテナが入れ替えられないように、DBは確かめない。JSの圧縮はしないので、CDNで行う。

コンテナの側では通信の相手を絞らないので、セキュリティグループで絞る。

| 受ける側 | 許可する相手 |
|---|---|
| ロードバランサー（443番） | 利用者。前にCDNを置くなら、CDNだけ |
| コンテナ（3000番） | ロードバランサーと、APIを直接呼ぶコンテナだけ |
| DB（5432番） | APIと、マイグレーションのタスクだけ |

秘密の値は、タスク定義の `secrets` で渡す。

```json
"secrets": [
  {
    "name": "SESSION_SECRET",
    "valueFrom": "arn:aws:ssm:<リージョン>:<アカウント>:parameter/<アプリ>/production/api/SESSION_SECRET"
  }
]
```

- 権限はタスク実行ロールに付ける。アプリが使うタスクロールには付けない。
- SSMの値を変えても、動いているコンテナには反映されない。`aws ecs update-service --cluster <名前> --service <名前> --force-new-deployment` で入れ替える。
- DBのマイグレーションは、同じイメージのコマンドを `node packages/db/src/migrate.ts` に変えたECSタスクで行う。`DATABASE_URL` だけを渡せばよい。
- 画面のファイルに入れた値は、誰でも見られる。公開してよい値だけを、ビルドに埋め込まず、`/config.json` のような配信時に差し替えるファイルで渡す。今は同じ場所の `/api` を使うため、設定はない。

## IAMの権限

手元の利用者には、`development`、`worktree`、`test` の値を読み書きする権限だけを付ける。ひな形の `scripts/setup-aws.mts` が作る。

本番には、使うサービスの `ssm:GetParameters` だけを付ける（例：`parameter/<アプリ>/production/api/*`）。付ける相手はECSのタスク実行ロールだけで、デプロイのジョブには付けない。

- `ssm:GetParametersByPath` は許可しない。上の階層を指定すると、その下をすべて読めるため。
- 暗号化に独自のKMSの鍵を使うなら、その鍵の `kms:Decrypt`（登録するなら `kms:Encrypt` も）が要る。
- **手元で使うSSOの利用者には、本番を読める権限セットを割り当てない。** AIエージェントは、手元の利用者と同じ権限で動く。プロファイルを分けるだけでは防げないため、本番のAWSアカウントを分けるのがよい。
- AIエージェントは、開発用の値を読み書きできる。同じ利用者に付けたほかのアプリの許可セットも、プロファイルを指定すれば使える。`development`、`worktree`、`test` には、漏れても作り直せる値だけを置く。
