import { spawnSync } from "node:child_process";
import {
	cpSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";

let dir: string;
beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "test-env-"));
	cpSync(join(import.meta.dirname, ".."), join(dir, "scripts"), {
		recursive: true,
	});
	writeFileSync(
		join(dir, "env.json"),
		'{ "api": ["DATABASE_URL", "TOKEN"], "web": ["API_URL"] }',
	);
	// 管理元の代わりに、どの変数にも同じ値を返す
	writeFileSync(
		join(dir, "scripts/env-source.mts"),
		"export const fetchValues = (_e, _s, names) => Object.fromEntries(names.map((name) => [name, process.env.VALUE]));",
	);
});
afterEach(() => rmSync(dir, { recursive: true }));

function node(args: string[], env: Record<string, string>) {
	const { status, stdout, stderr } = spawnSync(process.execPath, args, {
		cwd: dir,
		encoding: "utf8",
		env: { PATH: process.env.PATH, ...env },
	});
	return { status, stdout, stderr };
}
const read = (testEnv: string) =>
	node(
		[
			...["--input-type=module", "-e"],
			'import { readTestEnv } from "./scripts/test-env.mts"; console.log(JSON.stringify(readTestEnv()));',
		],
		{ TEST_ENV: testEnv },
	);

test("渡された値を読み、AIが足した変数は一覧の値を使う", () => {
	expect(read('{"api":{"TOKEN":"a"},"web":{}}').stdout).toBe(
		'{"api":{"TOKEN":"a"},"web":{}}\n',
	);
	writeFileSync(
		join(dir, ".ai-env.json"),
		'[{ "service": "api", "name": "TOKEN", "kind": "random", "test": "b" }]',
	);
	expect(read('{"api":{"TOKEN":"a"},"web":{}}').stdout).toBe(
		'{"api":{"TOKEN":"b"},"web":{}}\n',
	);
	expect(read("").stdout).toBe('{"api":{"TOKEN":"b"}}\n');
});

test("テスト用の値がないまま動かさない", () => {
	const { status, stderr } = read("");
	expect(status).toBe(1);
	expect(stderr).toContain("テスト用の値がありません: api/TOKEN");
});

const files = (value: string) =>
	node(["scripts/test-env.mts", dir], { VALUE: value });

test("CI用のファイルを作る。接続先は入れない", () => {
	expect(files("a")).toEqual({ status: 0, stdout: "", stderr: "" });
	expect(readFileSync(join(dir, "api.env"), "utf8")).toBe("TOKEN=a\n");
	expect(readFileSync(join(dir, "web.env"), "utf8")).toBe("");
});

test("ファイルに書けない、改行のある値は止める", () => {
	expect(files("1\n2")).toMatchObject({
		status: 1,
		stderr: "api/TOKEN: テスト用の値に改行は使えません\n",
	});
});
