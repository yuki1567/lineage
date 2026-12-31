import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

// get-parametersが1回に受け付ける数の上限
const MAX_NAMES = 10;

export const readJson = (path: string) =>
	JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));

type Parameter = { Name: string; Value: string; Type: string };

function getParameters(names: string[]): Parameter[] {
	const { error, status, stderr, stdout } = spawnSync(
		"aws",
		[
			...["ssm", "get-parameters", "--with-decryption", "--output", "json"],
			...["--names", ...names],
		],
		{ encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
	);
	if (error) throw new Error(`AWS CLIを起動できません（${error.message}）`);
	if (status !== 0) {
		// 権限のエラー文には、アカウントIDが入る
		const reason = stderr.trim().replace(/\b\d{12}\b/g, "<アカウントID>");
		const profile = process.env.AWS_PROFILE;
		const hint = profile
			? `\n認証の期限切れなら aws sso login --profile ${profile} を実行します`
			: "";
		throw new Error(`SSMから取得できません: ${reason}${hint}`);
	}
	return JSON.parse(stdout).Parameters;
}

/** 値を取る。1つでもなければ、名前を知らせて失敗する */
export function fetchValues(
	environment: string,
	service: string,
	names: string[],
) {
	const path = `/${readJson("../package.json").name}/${environment}/${service}`;
	const values: Record<string, string> = {};
	for (let i = 0; i < names.length; i += MAX_NAMES) {
		const chunk = names.slice(i, i + MAX_NAMES);
		for (const { Name, Value, Type } of getParameters(
			chunk.map((name) => `${path}/${name}`),
		)) {
			values[Name.slice(path.length + 1)] = Value;
			// GitHub Actionsのログで伏せる。標準出力は値の受け渡しに使う
			if (process.env.GITHUB_ACTIONS && Type === "SecureString")
				for (const line of Value.split("\n").filter(Boolean))
					console.error(`::add-mask::${line}`);
		}
	}
	const missing = names.filter((name) => !values[name]);
	if (missing.length > 0) {
		throw new Error(
			`SSMに値がありません: ${missing.map((name) => `${path}/${name}`).join(", ")}`,
		);
	}
	return values;
}
