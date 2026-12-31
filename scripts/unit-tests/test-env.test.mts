import { spawnSync } from "node:child_process";
import {
	chmodSync,
	cpSync,
	mkdirSync,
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
	writeFileSync(join(dir, "package.json"), '{ "name": "app" }');
	writeFileSync(
		join(dir, "env.json"),
		'{ "api": ["DATABASE_URL", "TOKEN"], "web": ["API_URL"] }',
	);
	mkdirSync(join(dir, "bin"));
	writeFileSync(join(dir, "bin/aws"), `#!/bin/sh\nprintf '%s' "$STORE"\n`);
	chmodSync(join(dir, "bin/aws"), 0o755);
});
afterEach(() => rmSync(dir, { recursive: true }));

function node(args: string[], env: Record<string, string>) {
	const { status, stdout, stderr } = spawnSync(process.execPath, args, {
		cwd: dir,
		encoding: "utf8",
		env: { PATH: `${join(dir, "bin")}:${process.env.PATH}`, ...env },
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

const files = (value: string, type: string) =>
	node(["scripts/test-env.mts", dir], {
		GITHUB_ACTIONS: "true",
		STORE: JSON.stringify({
			Parameters: [{ Name: "/app/test/api/TOKEN", Value: value, Type: type }],
		}),
	});

test("CI用のファイルを作り、秘密の値はログで伏せる", () => {
	expect(files("himitsu", "SecureString")).toEqual({
		status: 0,
		stdout: "",
		stderr: "::add-mask::himitsu\n",
	});
	expect(readFileSync(join(dir, "api.env"), "utf8")).toBe("TOKEN=himitsu\n");
	expect(readFileSync(join(dir, "web.env"), "utf8")).toBe("");
});

test("ファイルに書けない、改行のある値は止める", () => {
	expect(files("1\n2", "String")).toMatchObject({
		status: 1,
		stderr: "api/TOKEN: テスト用の値に改行は使えません\n",
	});
});
