#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";

const ENVIRONMENTS = ["development", "worktree"];
// get-parametersが1回に受け付ける数の上限
const MAX_NAMES = 10;

const readJson = (path: string) =>
	JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const send = (type: string, message: string) =>
	console.log(JSON.stringify({ type, message }));

type Response = { Parameters: { Name: string; Value: string }[] };

function fetchValues(path: string, names: string[]) {
	const values: Record<string, string> = {};
	for (let i = 0; i < names.length; i += MAX_NAMES) {
		const chunk = names.slice(i, i + MAX_NAMES);
		const { error, status, stderr, stdout } = spawnSync(
			"aws",
			[
				...["ssm", "get-parameters", "--with-decryption", "--output", "json"],
				...["--names", ...chunk.map((name) => `${path}/${name}`)],
			],
			{ encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
		);
		if (error) throw new Error(`AWS CLIを起動できません（${error.message}）`);
		if (status !== 0) {
			// 権限のエラー文には、アカウントIDが入る
			const reason = stderr.trim().replace(/\b\d{12}\b/g, "<アカウントID>");
			throw new Error(
				`SSMから取得できません: ${reason}\n認証の期限切れなら aws sso login --profile ${process.env.AWS_PROFILE} を実行します`,
			);
		}
		for (const { Name, Value } of (JSON.parse(stdout) as Response).Parameters) {
			values[Name.slice(path.length + 1)] = Value;
		}
	}
	return values;
}

function up(environment = "", service = "") {
	if (!ENVIRONMENTS.includes(environment)) {
		throw new Error(`環境は ${ENVIRONMENTS.join(" か ")} を指定してください`);
	}
	const names: string[] | undefined = readJson("../env.json")[service];
	if (!names) throw new Error(`env.json に ${service} がありません`);

	const app: string = readJson("../package.json").name;
	process.env.AWS_PROFILE ??= `${app}-dev`;
	const path = `/${app}/${environment}/${service}`;
	const values = fetchValues(path, names);
	const missing = names.filter((name) => !values[name]);
	if (missing.length > 0) {
		throw new Error(
			`SSMに値がありません: ${missing.map((name) => `${path}/${name}`).join(", ")}`,
		);
	}
	for (const name of names) send("rawsetenv", `${name}=${values[name]}`);
}

try {
	const { positionals, values } = parseArgs({
		allowPositionals: true,
		options: {
			"project-name": { type: "string" },
			environment: { type: "string" },
			service: { type: "string" },
		},
	});
	// Composeは down や metadata でも呼ぶ
	if (positionals[1] === "up") up(values.environment, values.service);
} catch (error) {
	send("error", (error as Error).message);
	process.exitCode = 1;
}
