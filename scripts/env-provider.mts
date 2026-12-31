#!/usr/bin/env node
import { parseArgs } from "node:util";
import { fetchValues, readJson } from "./ssm.mts";
import { fetchTestEnv } from "./test-env.mts";

const ENVIRONMENTS = ["development", "worktree"];

const send = (type: string, message: string) =>
	console.log(JSON.stringify({ type, message }));

/** 開発用：サービスの値を、1つずつ渡す */
function sendServiceEnv(environment = "", service = "") {
	if (!ENVIRONMENTS.includes(environment)) {
		throw new Error(`環境は ${ENVIRONMENTS.join(" か ")} を指定してください`);
	}
	const names: string[] | undefined = readJson("../env.json")[service];
	if (!names) throw new Error(`env.json に ${service} がありません`);
	const values = fetchValues(environment, service, names);
	for (const name of names) send("rawsetenv", `${name}=${values[name]}`);
}

/** テスト用：開発用の値とぶつからないように、全サービスの値を1つにまとめて渡す */
function sendTestEnv() {
	send("rawsetenv", `TEST_ENV=${JSON.stringify(fetchTestEnv())}`);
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
	if (positionals[1] === "up") {
		process.env.AWS_PROFILE ??= `${readJson("../package.json").name}-dev`;
		if (values.environment === "test") sendTestEnv();
		else sendServiceEnv(values.environment, values.service);
	}
} catch (error) {
	send("error", (error as Error).message);
	process.exitCode = 1;
}
