import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import envNames from "../env.json" with { type: "json" };
import { fetchValues } from "./env-source.mts";

type Values = Record<string, Record<string, string>>;

/** 動かす場所によって違うので、テストとCIの設定で決める接続先 */
const CONNECTIONS = ["api/DATABASE_URL", "web/API_URL"];

/** 管理元の `test` に置く変数 */
const testNames = () =>
	Object.entries(envNames as Record<string, string[]>).map(
		([service, names]) =>
			[
				service,
				names.filter((name) => !CONNECTIONS.includes(`${service}/${name}`)),
			] as const,
	);

export const fetchTestEnv = (): Values =>
	Object.fromEntries(
		testNames().map(([service, names]) => [
			service,
			fetchValues("test", service, names),
		]),
	);

/** コンテナに渡された値。自動実装のAIが足した変数は、登録される前なので一覧から読む */
export function readTestEnv(): Values {
	const env: Values = JSON.parse(process.env.TEST_ENV || "{}");
	const file = new URL("../.ai-env.json", import.meta.url);
	const added: { service: string; name: string; test?: string }[] = existsSync(
		file,
	)
		? JSON.parse(readFileSync(file, "utf8"))
		: [];
	for (const { service, name, test } of added)
		if (test !== undefined) env[service] = { ...env[service], [name]: test };
	assertNoMissing(env);
	return env;
}

/** 足りないまま動かすと、コンテナにある開発用の値が使われうる */
function assertNoMissing(env: Values) {
	const missing = testNames().flatMap(([service, names]) =>
		names
			.filter((name) => !env[service]?.[name])
			.map((name) => `${service}/${name}`),
	);
	if (missing.length > 0)
		throw new Error(
			`テスト用の値がありません: ${missing.join(", ")}（docs/environment.md の「変数を足す」）`,
		);
}

/** CIで、`docker run --env-file` に渡すファイルを作る */
function writeEnvFiles(dir: string) {
	for (const [service, values] of Object.entries(fetchTestEnv())) {
		const lines = Object.entries(values).map(([name, value]) => {
			if (value.includes("\n"))
				throw new Error(`${service}/${name}: テスト用の値に改行は使えません`);
			return `${name}=${value}\n`;
		});
		writeFileSync(join(dir, `${service}.env`), lines.join(""));
	}
}

if (import.meta.main) {
	const [dir] = process.argv.slice(2);
	try {
		if (!dir) throw new Error("使い方: node scripts/test-env.mts <作る場所>");
		writeEnvFiles(dir);
	} catch (error) {
		console.error((error as Error).message);
		process.exitCode = 1;
	}
}
