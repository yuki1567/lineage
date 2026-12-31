# AWSでの環境変数

環境変数は、AWS SSM Parameter Store（東京リージョン）で管理する。変数の足し方や、テスト用の値の決まりは[環境変数](environment.md)を読む。

SSMでの名前は `/<アプリ>/<環境>/<サービス>/<変数名>`。アプリは `package.json` の `name`、環境は `development`、`worktree`、`test`、`production`。秘密の値はSecureStringにする。

## 手元の準備

開発者ごとに、パソコンで1回だけ行う。AWS CLIが必要。

```sh
aws configure sso --profile <アプリ>-dev
```

| 聞かれる項目 | 入れるもの |
|---|---|
| SSO session name | 好きな名前（例：アプリの名前） |
| SSO start URL、SSO region | 管理者から伝えられた値 |
| SSO registration scopes | そのままEnter |
| アカウント、ロール | 管理者から伝えられたアカウントと、`<アプリ>-dev`。1つだけなら自動で選ばれる |
| Default client Region | `ap-northeast-1`。違うと、値が見つからない |
| CLI default output format | そのままEnter |

`docker compose up` でログインの期限切れと出たら、次を実行する。

```sh
aws sso login --profile <アプリ>-dev
```

別の名前のプロファイルを使うなら、`AWS_PROFILE` で指定する。

## 値を登録する

`production` はAWSの画面で、ほかは手元からも登録できる。次のようにすると、値が画面にもコマンドの履歴にも残らない。

```sh
printf '値: '; read -rs value; echo
printf %s "$value" | aws ssm put-parameter --profile <アプリ>-dev --type SecureString \
  --name /<アプリ>/development/api/SESSION_SECRET --value file:///dev/stdin; unset value
```

値を変えるときは `--overwrite` を付ける。前の値はSSMの履歴に残る。開発者の権限では履歴の一覧を見られないので、前の値に戻すときは管理者に頼む。消すときは `aws ssm delete-parameter --profile <アプリ>-dev --name <名前>` を使う。

## 権限

| 使う人 | できること |
|---|---|
| 開発者（許可セット `<アプリ>-dev`） | `development`、`worktree`、`test` の値の読み取り、追加、変更、削除 |
| 自動実装（ロール `<アプリ>-ai`、Secret `ENV_APPLY_LOGIN`） | `development` と `test` の値の読み取り、追加、変更。`main` のワークフローだけが使える |
| CIと自動実装の準備（ロール `<アプリ>-test`、Secret `ENV_TEST_LOGIN`） | `test` の値の読み取り。`main` とPRのワークフローだけが使える |

- ロールのARNはアカウントIDを含むので、公開ログで隠れるSecretに入れる。
- `ssm:GetParametersByPath` は許可しない。上の階層を指定すると、その下をすべて読めるため。
- 暗号化に独自のKMSの鍵を使うなら、その鍵の `kms:Decrypt`（登録するなら `kms:Encrypt` も）が要る。
- **手元で使うSSOの利用者には、本番を読める許可セットを割り当てない。** AIエージェントは、手元の利用者と同じ権限で動く。プロファイルを分けるだけでは防げないため、本番のAWSアカウントを分けるのがよい。同じ利用者に付けたほかのアプリの許可セットも、プロファイルを指定すれば使える。

## 本番

ECSのタスク定義の `secrets` で渡す。

```json
"secrets": [
  {
    "name": "SESSION_SECRET",
    "valueFrom": "arn:aws:ssm:<リージョン>:<アカウント>:parameter/<アプリ>/production/api/SESSION_SECRET"
  }
]
```

- タスク実行ロールに、使うサービスの `ssm:GetParameters` だけを付ける（例：`parameter/<アプリ>/production/api/*`）。アプリが使うタスクロールと、デプロイのジョブには付けない。
- SSMの値を変えても、動いているコンテナには反映されない。`aws ecs update-service --cluster <名前> --service <名前> --force-new-deployment` で入れ替える。
- 通信の相手は、セキュリティグループで絞る。
