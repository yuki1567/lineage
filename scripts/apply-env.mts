#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";

const USAGE = `自動実装のAIが足したか変えた環境変数を、開発用とテスト用の値としてAWSに反映する。使い方:
  node scripts/apply-env.mts check   .ai-env.json の誤りと書き忘れを調べる
  node scripts/apply-env.mts apply <一覧> <変更前のコミット> <変更後のコミット>   調べてからAWSに反映する`;

type Env = Record<string, string[]>;
export type Item = { service: string; name: string; test?: string } & (
	| { kind: "value"; value: string }
	| { kind: "random" }
	| { kind: "manual"; note: string }
);

const KEYS = { value: ["value"], random: [], manual: ["note"] };

const ids = (env: Env) =>
	Object.entries(env).flatMap(([service, names]) =>
		names.map((name) => `${service}/${name}`),
	);

function itemError(item: Record<string, unknown>) {
	const kind = String(item.kind);
	if (!Object.hasOwn(KEYS, kind))
		return "kind は value、random、manual のどれかにする";
	const extra: string[] = KEYS[kind as keyof typeof KEYS];
	const texts = "test" in item ? [...extra, "test"] : extra;
	const keys = ["service", "name", "kind", ...texts];
	if (Object.keys(item).sort().join() !== [...keys].sort().join())
		return `項目は ${keys.join("、")} だけにする`;
	const wrong = texts.find((key) => {
		const text = item[key];
		return typeof text !== "string" || !/^\P{Cc}{1,2000}$/u.test(text);
	});
	return wrong && `${wrong} は、改行のない2000文字までの文字列にする`;
}

/** 一覧の誤りと、env.json に足したのに一覧にないもの */
export function findErrors(list: unknown, before: Env, after: Env) {
	if (!Array.isArray(list)) return ["一覧は配列にする"];
	const known = new Set(ids(after));
	const listed = list.map((item) => `${item?.service}/${item?.name}`);
	return [
		...[...known]
			// AWSでの名前に、そのまま入れる
			.filter((id) => !/^[a-z][a-z0-9-]*\/[A-Z][A-Z0-9_]*$/.test(id))
			.map((id) => `${id}: env.json の名前が正しくない`),
		...list.flatMap((item, index) => {
			const id = listed[index] as string;
			const error = itemError(item ?? {});
			return [
				...(error ? [`${id}: ${error}`] : []),
				...(known.has(id) ? [] : [`${id}: env.json にない`]),
				...(listed.indexOf(id) === index ? [] : [`${id}: 重なっている`]),
			];
		}),
		...ids(after)
			.filter((id) => !ids(before).includes(id) && !listed.includes(id))
			.map((id) => `${id}: env.json に足したのに、一覧にない`),
		...list.flatMap((item, index) => {
			const id = listed[index] as string;
			return known.has(id) && !ids(before).includes(id) && !("test" in item)
				? [`${id}: 足した変数には、テスト用の値の test が要る`]
				: [];
		}),
	];
}

function ssm(args: string[], input?: string) {
	return JSON.parse(
		execFileSync("aws", ["ssm", ...args, "--output", "json"], {
			encoding: "utf8",
			input,
			stdio: ["pipe", "pipe", "inherit"],
		}),
	);
}

const find = (path: string) =>
	// 復号しないので、登録済みの秘密の値は読まない
	ssm(["get-parameters", "--names", path]).Parameters[0];

/** 追加か更新をして、PRに載せる結果を返す */
function put(path: string, value: string, newType: string, old = find(path)) {
	ssm(
		[
			...["put-parameter", "--name", path, "--type", old?.Type ?? newType],
			...["--value", "file:///dev/stdin", ...(old ? ["--overwrite"] : [])],
		],
		value,
	);
	return old ? `更新（前の値は、SSMの履歴のバージョン${old.Version}）` : "追加";
}

function applyDevelopment(path: string, item: Item) {
	if (item.kind === "manual") return `手動で登録（${item.note}）`;
	if (item.kind === "value") return put(path, item.value, "String");
	const old = find(path);
	if (old) return "登録済み";
	const value = randomBytes(32).toString("base64url");
	return `${put(path, value, "SecureString", old)}（ランダムな値）`;
}

function applyItem(app: string, item: Item) {
	const id = `${item.service}/${item.name}`;
	const results = [
		`開発用は${applyDevelopment(`/${app}/development/${id}`, item)}`,
	];
	if (item.test !== undefined)
		results.push(`テスト用は${put(`/${app}/test/${id}`, item.test, "String")}`);
	return `- \`${id}\`：${results.join("、")}`;
}

const readJson = (path: string) => JSON.parse(readFileSync(path, "utf8"));
const envAt = (commit: string): Env =>
	JSON.parse(
		execFileSync("git", ["show", `${commit}:env.json`], { encoding: "utf8" }),
	);

function main() {
	const [mode, ...args] = process.argv.slice(2);
	const [file, before, after] =
		mode === "check" ? [".ai-env.json", "origin/main"] : args;
	if (
		!file ||
		!before ||
		(mode === "check" ? args.length > 0 : mode !== "apply" || !after)
	)
		throw new Error(USAGE);

	const list = existsSync(file) ? readJson(file) : [];
	const errors = findErrors(
		list,
		envAt(before),
		after ? envAt(after) : readJson("env.json"),
	);
	// 1つでも誤りがあれば、何も反映しない
	if (errors.length > 0) {
		console.log(errors.map((error) => `- 誤り：${error}`).join("\n"));
		process.exitCode = 1;
		return;
	}
	if (mode === "check") {
		console.log(`誤りはありません（${list.length}件）`);
		return;
	}
	const app = readJson("package.json").name;
	for (const item of list) console.log(applyItem(app, item));
}

if (import.meta.main) {
	try {
		main();
	} catch (error) {
		console.error((error as Error).message);
		process.exitCode = 1;
	}
}
