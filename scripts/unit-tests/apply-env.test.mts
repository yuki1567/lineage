import { spawnSync } from "node:child_process";
import {
	chmodSync,
	cpSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { findErrors } from "../apply-env.mts";

const before = { api: ["DATABASE_URL"], web: [] };
const after = { api: ["DATABASE_URL", "TOKEN"], web: [] };
const token = { service: "api", name: "TOKEN", test: "dummy" };

test.each([
	["値", [{ ...token, kind: "value", value: "a" }]],
	["ランダム", [{ ...token, kind: "random" }]],
	["手動", [{ ...token, kind: "manual", note: "管理画面で発行" }]],
	[
		"元からある変数の変更",
		[
			{ ...token, kind: "random" },
			{ service: "api", name: "DATABASE_URL", kind: "value", value: "b" },
		],
	],
])("正しい一覧に誤りはない（%s）", (_, list) => {
	expect(findErrors(list, before, after)).toEqual([]);
});

test.each([
	["書き忘れ", [], "api/TOKEN: env.json に足したのに、一覧にない"],
	["配列でない", {}, "一覧は配列にする"],
	["空の項目", [null], "undefined/undefined: env.json にない"],
	[
		"知らない種類",
		[{ ...token, kind: "constructor" }],
		"api/TOKEN: kind は value、random、manual のどれかにする",
	],
	[
		"余分な項目",
		[{ ...token, kind: "random", value: "a" }],
		"api/TOKEN: 項目は service、name、kind、test だけにする",
	],
	[
		"テスト用の値がない",
		[{ service: "api", name: "TOKEN", kind: "random" }],
		"api/TOKEN: 足した変数には、テスト用の値の test が要る",
	],
	[
		"改行のある値",
		[{ ...token, kind: "value", value: "a\nb" }],
		"api/TOKEN: value は、改行のない2000文字までの文字列にする",
	],
	[
		"env.json にない変数",
		[{ service: "../production/api", name: "TOKEN", kind: "random" }],
		"../production/api/TOKEN: env.json にない",
	],
	[
		"重なり",
		[
			{ ...token, kind: "random" },
			{ ...token, kind: "random" },
		],
		"api/TOKEN: 重なっている",
	],
])("誤りを見つける（%s）", (_, list, message) => {
	expect(findErrors(list, before, after)).toContain(message);
});

test("env.json の名前で、ほかの環境を指せない", () => {
	const env = { "../production/api": ["TOKEN"] };
	const list = [{ ...token, service: "../production/api", kind: "random" }];
	expect(findErrors(list, before, env)).toEqual([
		"../production/api/TOKEN: env.json の名前が正しくない",
	]);
});

// 管理元の代わりに、渡された内容を calls に残す
const FAKE_SOURCE = `
import { appendFileSync } from "node:fs";
export function putValue(environment, id, value, options) {
	appendFileSync("calls", JSON.stringify({ environment, id, value, ...options }) + "\\n");
	return "追加";
}
`;

let dir: string;
beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "apply-env-"));
	cpSync(
		join(import.meta.dirname, "../apply-env.mts"),
		join(dir, "apply-env.mts"),
	);
	writeFileSync(join(dir, "env-source.mts"), FAKE_SOURCE);
	mkdirSync(join(dir, "bin"));
	// gitのないコンテナでも動かす。コミットの代わりにフォルダを読む
	writeFileSync(join(dir, "bin/git"), '#!/bin/sh\ncat "$(echo "$2" | tr : /)"');
	chmodSync(join(dir, "bin/git"), 0o755);
	for (const [name, env] of Object.entries({ before, after })) {
		mkdirSync(join(dir, name));
		writeFileSync(join(dir, name, "env.json"), JSON.stringify(env));
	}
});
afterEach(() => rmSync(dir, { recursive: true }));

function apply(list: unknown) {
	writeFileSync(join(dir, "list.json"), JSON.stringify(list));
	const { status, stdout } = spawnSync(
		process.execPath,
		["apply-env.mts", "apply", "list.json", "before", "after"],
		{
			cwd: dir,
			encoding: "utf8",
			env: { PATH: `${join(dir, "bin")}:${process.env.PATH}` },
		},
	);
	const calls = join(dir, "calls");
	const written = existsSync(calls)
		? readFileSync(calls, "utf8")
				.trimEnd()
				.split("\n")
				.map((line) => JSON.parse(line))
		: [];
	return { status, stdout, written };
}

test("種類ごとに開発用とテスト用の値を反映し、結果に値を書かない", () => {
	const { status, stdout, written } = apply([
		{ ...token, kind: "random" },
		{ service: "api", name: "DATABASE_URL", kind: "value", value: "new-url" },
	]);
	expect(status).toBe(0);
	expect(stdout).toBe(
		"- `api/TOKEN`：開発用は追加、テスト用は追加\n- `api/DATABASE_URL`：開発用は追加\n",
	);
	expect(written).toEqual([
		{
			environment: "development",
			id: "api/TOKEN",
			value: expect.stringMatching(/^[\w-]{43}$/),
			secret: true,
			keepExisting: true,
		},
		{ environment: "test", id: "api/TOKEN", value: "dummy", secret: false },
		{
			environment: "development",
			id: "api/DATABASE_URL",
			value: "new-url",
			secret: false,
		},
	]);
});

test("手動のものは、テスト用の値だけを反映する", () => {
	expect(apply([{ ...token, kind: "manual", note: "管理画面で発行" }])).toEqual(
		{
			status: 0,
			stdout:
				"- `api/TOKEN`：開発用は手動で登録（管理画面で発行）、テスト用は追加\n",
			written: [
				{ environment: "test", id: "api/TOKEN", value: "dummy", secret: false },
			],
		},
	);
});

test("1つでも誤りがあれば、何も反映しない", () => {
	const { status, stdout, written } = apply([
		{ ...token, kind: "random" },
		{ service: "api", name: "OTHER", kind: "random" },
	]);
	expect(status).toBe(1);
	expect(stdout).toBe("- 誤り：api/OTHER: env.json にない\n");
	expect(written).toEqual([]);
});
