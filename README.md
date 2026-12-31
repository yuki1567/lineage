# lineage

| 場所 | 内容 |
|---|---|
| apps/web | 画面（React、TanStack Start） |
| apps/api | API（Hono） |
| packages/db | DBへの接続、テーブルの定義、マイグレーション（Drizzle、PostgreSQL）。DBを使うアプリで共有する |
| packages/utils | 業務に関係しない、汎用の関数。1つの関数を1ファイルに書き、`utils/<ファイル名>` で読み込む |
| packages/contracts | 画面、API、バッチの間で受け渡すデータの形と条件（Zod） |
| e2e-tests | ブラウザで動かす通しのテスト（Playwright） |
| docs/api、docs/database | APIとDBの資料。対象ごと、テーブルごとに1ファイルで、コードから自動で作られる |
| Dockerfile | 手元用（`dev`）と本番用（`spa`）のイメージ |
| scripts、env.json | 環境変数をAWSから取って渡す仕組み |
| .github/checks | CIだけで動かす検査 |
| .github/ai-compose.yaml | 自動実装のAIがコマンドを動かすコンテナと、そのDB |
| .github/ai-protected-paths | 共通ハーネスの自動実装に変えさせないファイルの一覧 |
| .github/ai-allowed-domains | 自動実装に通信を許す接続先の一覧 |
| .claude/hooks/project-lint.sh | 手元のClaude Codeが編集したファイルのLint。共通ハーネスが呼ぶ |

## 開発に参加する

開発者ごとに、パソコンで1回だけ行う。Git、Docker、Node.js 26、AWS CLIが必要。

1. 管理者に、GitHubのリポジトリの権限と、[AWSの許可セットの割り当て](docs/environment.md#開発者に割り当てる)を頼む。
2. cloneしたフォルダで、push時の機密情報の検査を有効にする。しないと、検査されずにpushされる。

   ```sh
   bash .security/setup.sh
   ```

3. [AWSのプロファイルを作る](docs/environment.md#手元で使う)。

## 開発

アプリ、pnpm、ブラウザ、DBはコンテナの中で動く。環境変数は、起動のたびにAWSのSSMから自動で取る。最初に[参加の準備](#開発に参加する)をし、このフォルダで起動する。

```sh
docker compose up -d
```

依存パッケージのインストールとDBの準備も自動で行われ、http://127.0.0.1:5173 で画面が開く。コードを変えた後や `git pull` の後は、`docker compose restart api web` で反映する（Macでの変更は、コンテナに自動では伝わらないことがある）。止めるときは `docker compose down`。

コマンドは、起動した `web` コンテナの中で動かす。`node_modules` にはLinux用のプログラムが入るので、パソコン側で `pnpm` を直接動かさない。

```sh
docker compose exec web pnpm test
```

| コマンド | 内容 |
|---|---|
| `pnpm lint`、`pnpm lint:fix` | Lintと書式の検査、修正 |
| `pnpm typecheck` | 型チェック |
| `pnpm test` | 部品とAPIのテスト |
| `pnpm test:e2e` | ブラウザの通しのテスト。専用のDBを使って動かす |
| `pnpm build` | 画面のビルド |
| `pnpm db:generate` | `packages/db/src/schema/` の変更から、`packages/db/migrations/` にマイグレーションを作る |
| `pnpm docs:update` | APIとDBの資料を作り直す |

- 動いている様子は `docker compose logs -f api web` で見る。
- 通しのテストが失敗したときの記録は、`docker compose cp web:/tmp/test-results .` で取り出す。CIで失敗したときは、Actionsの実行結果の `playwright-report` を取り出し、展開したフォルダを `npx playwright show-report <フォルダ>` で開く（7日間残る）。
- DBの中身は `docker compose exec db psql -U app` で見る。
- 依存パッケージは `docker compose exec web pnpm --filter web add --save-exact <名前>` のように、版を固定して足す。足した後や、ほかの人の変更を取り込んだ後は、起動コマンドをもう一度実行すると、依存パッケージとDBが最新になる。
- 開発用のデータは `docker compose exec api pnpm db:seed` で入れる。DBの接続先は `api` コンテナにだけある。
- マイグレーションを作った後も、起動コマンドをもう一度実行するとDBに当たる。
- 同時に2つ動かすときは、`WEB_PORT=5174` を付けて画面のポートを変える。
- Node.jsの版を上げるときは、`Dockerfile` と `package.json` の `engines` を同じ版にする。違っているとインストールが止まる。

### テスト

テストは種類で分ける。

| 種類 | 確かめること | 場所 |
|---|---|---|
| 単体 | 1つのファイルの動き。DBは使わない | 実装のそば。対象と同じフォルダの `unit-tests/` |
| 結合（API） | 組み立てたAPIの動きか、本物のDBを使う処理 | `apps/api/src/integration-tests/` にまとめる。`src` の外の `scripts` は、対象と同じフォルダの `integration-tests/` |
| 結合（画面） | 入力の誤り、送信中、0件、APIの失敗など、状態による表示の違い。APIの応答は差し替える | `apps/web/src/integration-tests/` にまとめる |
| 通し | 主な操作が、画面からDBまでつながること | `e2e-tests/` |

ファイル名は、単体なら実装のファイル名（`validate.test.ts`）、結合なら確かめる機能や動きの名前（`health.test.ts`、`error-handling.test.ts`）にする。APIの結合テストでは、DBを `startTestDb` で作り、`createApp` に渡して呼び出す。

```ts
await using testDb = await startTestDb();
const app = createApp(testDb.db);
const response = await app.request("/api/health");
```

画面を描画するテストは、単体も結合も、ファイル名を `.test.tsx` にする。ブラウザの代わりにhappy-domで動き、描画と操作にはTesting Libraryを使う。APIの応答は、`fetch` を差し替えて決める。差し替えと描画した画面は、テストごとに自動で片付く。

```tsx
vi.stubGlobal("fetch", async () => Response.json([]));
render(<対象の部品 />);
```

`pnpm test` は単体と結合の両方を動かす。片方だけなら `pnpm test unit-tests` か `pnpm test integration-tests` とする。どちらのフォルダも、本番のイメージに入らない。

`apps/web/src/routes/` のファイルはページとして扱われるので、テストを置かない。

テストは、開発用と同じPostgreSQLに一時的なデータベースを作って動く。開発用のデータには触れない。APIかDBを変えて資料を更新し忘れると、`pnpm test` が失敗する。

通しのテストは、テスト用のサーバーを自動で起動して動く。開発用のデータに触れないように、専用のDB `e2e` にいつもつなぐ。DBは、なければ自動で作られる。

```sh
docker compose exec web pnpm test:e2e
```

## 機能を足す

画面とAPIのコードは、種類別ではなく機能ごとのフォルダにまとめる。フォルダは、入れるファイルができたときに作る。

| 場所 | 入れるもの |
|---|---|
| `apps/api/src/modules/<機能>/` | その機能のAPI（`routes.ts`）と、長くなったときに分ける業務の処理（`service.ts`） |
| `apps/api/src/middleware/` | どのAPIにも共通する、HTTPの入口と出口の処理（認証、入力の検査、エラーの返し方など） |
| `apps/api/src/config/`、`apps/web/src/config/` | 環境変数の決まり |
| `apps/api/src/spa/` | SPAのとき、ビルドした画面のファイルを返す処理 |
| `apps/api/src/clients/` | メールや決済など、外部サービスとの通信 |
| `apps/web/src/features/<機能>/` | その機能の部品とフック |
| `apps/web/src/components/` | 複数の機能で使う部品 |

- 機能の名前は、画面とAPIでそろえる。
- ほかの機能の `routes.ts` は読み込まない。ほかの機能の処理を使うときは、その `service.ts` を読み込み、互いに読み込み合わない。
- 入力の決まりは `packages/contracts`、テーブルは `packages/db` に置く。画面とAPI、複数のアプリで共有するため、機能のフォルダには入れない。

- **入力の決まり**は、`packages/contracts/src/<対象>.ts` にZodで書いて `index.ts` から公開し、画面とAPIの両方で使う。条件だけを書き、利用者に見せる文は書かない。APIが画面に返すデータの型は、APIのコードから伝わるので、ここには書かない。
- **テーブル**は `packages/db/src/schema/<テーブル>.ts` に1つずつ書き、同じフォルダの `index.ts` から公開して、`tableNames` に日本語名を書く。
- **開発用のデータ**は、`packages/db/seed/<テーブル>.ts` に入れる処理を書き、同じフォルダの `index.ts` の `seeds` に足す。何度動かしてもよいように、`id` を固定して `onConflictDoNothing()` を付ける。本番のイメージには入らないので、本番でも要るデータはマイグレーションに書く（`docker compose exec web pnpm --filter db exec drizzle-kit generate --custom` で空のSQLを作る）。
- **API**は `apps/api/src/modules/<機能>/routes.ts` にまとめ、`app.ts` の `createApp` に `.route()` でつなげる。`describeRoute` の内容が資料になり、`validate` が入力の誤りを400で返す。
- **画面**からは、`apps/web/src/api.ts` の `api` を `parseResponse` で包んで呼ぶ。APIの型が画面まで伝わる。
- **エラー**は、APIが `{ code }` で返し、画面が `apps/web/src/error-messages.ts` の `errorMessage` で文に変える。入力の誤りは、同じファイルの `fieldMessages` で `{ 項目: 文 }` に変える。送信の前にZodで確かめた誤りも渡せる。コードは `packages/contracts/src/errors.ts` に足す。予想外のエラーは共通の処理が受けるので、APIごとに `try` で囲まない。
- **見た目**は、Tailwind CSSのクラスで書く。色や書体は、`apps/web/src/styles.css` の `@theme` に名前を付けて決める。

画面のページは `apps/web/src/routes/` にファイルを置いて増やす。URLとの対応だけを書き、中身は `apps/web/src/features/<機能>/` に置く。`routeTree.gen.ts` は起動中かビルド時に自動で作られるので、手で直さずにコミットする。

## CI

- CIのLint、型チェック、テストは、手元と同じ環境のコンテナとDBで動かす。別のジョブで `Dockerfile` から本番用のイメージも作り、起動して通しのテストを動かし、修正版のある重大な脆弱性がないかを調べる。マージに必須の `check` は、すべてのジョブが合格したときだけ合格になる。
- 依存パッケージ、イメージ、GitHub Actionsの新しい版は、Dependabotが週に1回PRにする（`.github/dependabot.yml`）。
- `// biome-ignore` で重要な規則（`noProcessEnv`）を止めると、CIが失敗する。例外が要るときは `biome.json` に書く。

## 自動実装

共通ハーネスの自動実装で、AIが動かすコマンドと、人が気を付けること。

- 手元と同じイメージのコンテナ（`.github/ai-compose.yaml` の `box`）の中で、同じ `pnpm` のコマンドをそのまま動かす。依存パッケージは入れてあり、DBも起動している。`pnpm test` も `pnpm test:e2e` も、準備なしで動く。
- パッケージは、一番上のフォルダで `pnpm --filter web add --save-exact <名前>` のように、版を固定して足す。
- 環境変数を足すか、開発用の値を変えるときは、`.ai-env.json` に書き、`pnpm env:check` で確かめる（[書き方](docs/environment.md#自動実装で使う)）。
- Redisなどを足すときは、人が先に `compose.yaml` と `.github/ai-compose.yaml` を変える。`.github/` はAIが変えられないため。
- インストール時にスクリプトを動かすパッケージは、`pnpm-workspace.yaml` の `allowBuilds` に人が書いてから任せる。書かないとインストールが失敗する。
- AIのPRでは、`package.json` のコマンドと依存パッケージの変更を必ず見る。`test` などの中身を変えると、テストを動かさずにCIに合格できる。
- `.github/ai-protected-paths` に書かれたファイルの名前を変えたときは、一覧も直す。古い名前のままだと守られない。

## 画面をSPAかSSRで動かす

SPAで動かす。本番のコンテナは `spa` の1つで、APIが画面のファイルも返す。SSRに変えるときは、ひな形の `create-app` に `ssr` を指定して別のアプリを作り、見比べて直す。

SSRに切り替えても動くように、SPAのうちから次を守る。

- **`window` や `localStorage` は、`useEffect` か操作への反応の中で使う。** 部品の本体と `loader` は、サーバーでも動く。
- **ファイルの一番外側に、書き換えられる値を置かない。** サーバーでは全員のアクセスで共有される。APIも同じ。Lintでは検出しない。
- **フォームは、Reactが動き出すまで無効にする**（`@tanstack/react-router` の `useHydrated`）。動き出す前の入力と送信は失われる。

### ログイン情報は画面用サーバーに渡さない

他人の情報が混ざらないように、`apps/web/src/server.ts` がCookieなどを捨てる。SSRで作るのは誰が見ても同じ内容だけで、個人の内容はブラウザがAPIから直接読む。

- ログイン後のページは、親のルートに `ssr: false` を書いてまとめる。子のルートに引き継がれる。
- URLに個人用の鍵を入れない。この仕組みをすり抜ける。
- 個人の内容を最初のHTMLに入れる必要があるアプリでは、設計のときにこの既定を見直す。

### 日時

保存とAPIの受け渡しは、UTCのように時点が一意に決まる形にする。表示は、実行環境の設定に任せず、日時の意味で決めたタイムゾーンを書く。

| 日時の意味 | 使うタイムゾーン |
|---|---|
| 国内向けの日時（既定） | `Asia/Tokyo` |
| 店舗の予約など、場所に結び付く日時 | その場所 |
| 海外の利用者もいるサービスの日時 | 利用者の設定。なければブラウザの時間を、ブラウザだけで表示する |
| 誕生日など、時刻のない日付 | 変換しない |

「今日」や締め切りの判定、日別の集計は、APIが業務のタイムゾーンで行う。
