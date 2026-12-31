import { defineConfig, devices } from "@playwright/test";
import { readTestEnv } from "./scripts/test-env.mts";

// 開発用のサーバーと同時に動かせるように、別のポートを使う
const API_PORT = 3100;
const SPA_PORT = 5273;

const url = (port: number) => `http://127.0.0.1:${port}`;
// 起動済みの本番用イメージに対して動かすときに渡す
const target = process.env.E2E_URL;
const testEnv = target ? {} : readTestEnv();

const web = {
	command: `pnpm --filter web exec vite --port ${SPA_PORT}`,
	url: url(SPA_PORT),
	env: {
		...testEnv.web,
		// ブラウザの日本時間と変えて、タイムゾーンの指定漏れを見つける
		TZ: "UTC",
		API_URL: url(API_PORT),
		// 分けないと、二重起動としてViteが止まる
		WEB_CACHE_DIR: "node_modules/.vite-e2e",
	},
};

export default defineConfig({
	testDir: "e2e-tests",
	outputDir: process.env.E2E_OUTPUT_DIR ?? "test-results",
	forbidOnly: !!process.env.CI,
	reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
	use: {
		...devices["Desktop Chrome"],
		timezoneId: "Asia/Tokyo",
		trace: "retain-on-failure",
	},
	projects: [{ name: "spa", use: { baseURL: target ?? url(SPA_PORT) } }],
	webServer: target
		? // 起動の直後はつながらないことがあるので、応答するまで待つ
			{ command: "sleep 60", url: target, reuseExistingServer: true }
		: [
				{
					command:
						"node packages/db/scripts/create-db.ts && pnpm db:migrate && node apps/api/src/server.ts",
					url: `${url(API_PORT)}/api/health`,
					env: {
						...testEnv.api,
						TZ: "UTC",
						PORT: String(API_PORT),
						// 開発用のデータに触れないように、いつもテスト用のDBにつなぐ
						DATABASE_URL: "postgres://app@db:5432/e2e",
					},
				},
				web,
			],
});
