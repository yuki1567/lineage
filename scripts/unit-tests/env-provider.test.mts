import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";

let dir: string;

// 管理元の代わりに、決めた値を返す
const FAKE_SOURCE = `
const store = JSON.parse(process.env.STORE);
export function fetchValues(environment, service, names) {
	if (store.error) throw new Error(store.error);
	return Object.fromEntries(names.map((n) => [n, store[\`\${environment}/\${service}/\${n}\`]]));
}
`;

beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "env-provider-"));
	cpSync(join(import.meta.dirname, ".."), join(dir, "scripts"), {
		recursive: true,
	});
	writeFileSync(join(dir, "scripts/env-source.mts"), FAKE_SOURCE);
	writeFileSync(join(dir, "env.json"), '{ "api": ["A", "B"], "web": ["C"] }');
});
afterEach(() => rmSync(dir, { recursive: true }));

function run(command: string, store: object, environment = "development") {
	const args = ["compose", "--project-name=x", command];
	if (command !== "metadata") {
		args.push(`--environment=${environment}`, "--service=api", "api-env");
	}
	const { status, stdout } = spawnSync(
		join(dir, "scripts/env-provider.mts"),
		args,
		{
			encoding: "utf8",
			env: { PATH: process.env.PATH, STORE: JSON.stringify(store) },
		},
	);
	const messages = stdout.split("\n").filter(Boolean);
	return { status, messages: messages.map((line) => JSON.parse(line)) };
}

test("選んだサービスの値だけを、改行や記号もそのままComposeに渡す", () => {
	const value = '1行目\n"2行目" $(id) $HOME =';
	const store = {
		"worktree/api/A": value,
		"worktree/api/B": "b",
		"worktree/web/C": "c",
	};
	expect(run("up", store, "worktree")).toEqual({
		status: 0,
		messages: [
			{ type: "rawsetenv", message: `A=${value}` },
			{ type: "rawsetenv", message: "B=b" },
		],
	});
});

test.each([
	[
		"値を取れない",
		{ error: "ログインの期限切れ" },
		"development",
		/^ログインの期限切れ$/,
	],
	["本番を指定した", {}, "production", /development か worktree/],
])("%sときは、値を渡さず理由だけを返す", (_, store, environment, reason) => {
	const { status, messages } = run("up", store, environment);
	expect(status).toBe(1);
	expect(messages).toEqual([
		{ type: "error", message: expect.stringMatching(reason) },
	]);
});

test("テスト用の値は、全サービスを1つにまとめて渡す。接続先は取らない", () => {
	writeFileSync(
		join(dir, "env.json"),
		'{ "api": ["DATABASE_URL", "A"], "web": ["API_URL"] }',
	);
	expect(run("up", { "test/api/A": "a" }, "test")).toEqual({
		status: 0,
		messages: [
			{ type: "rawsetenv", message: 'TEST_ENV={"api":{"A":"a"},"web":{}}' },
		],
	});
});

test.each(["down", "metadata"])("%s では、値を取らない", (command) => {
	expect(run(command, { error: "呼ばれないはず" })).toEqual({
		status: 0,
		messages: [],
	});
});
