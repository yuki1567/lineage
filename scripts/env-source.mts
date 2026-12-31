// 環境変数を、AWSのSSM Parameter Storeとやり取りする
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

// get-parametersが1回に受け付ける数の上限
const MAX_NAMES = 10;

const app = JSON.parse(
	readFileSync(new URL("../package.json", import.meta.url), "utf8"),
).name;

type Parameter = { Name: string; Value: string; Type: string; Version: number };

function ssm(args: string[], input?: string): { Parameters: Parameter[] } {
	// 手元では、アプリごとのプロファイルを使う
	const profile = process.env.AWS_ACCESS_KEY_ID
		? undefined
		: (process.env.AWS_PROFILE ?? `${app}-dev`);
	const command = ["aws", "ssm", ...args, "--output", "json"];
	// Node.jsが渡す標準入力はソケットで、Linuxでは /dev/stdin として開けない。catでパイプに変える
	const [file = "", ...rest] =
		input === undefined
			? command
			: ["sh", "-c", 'cat | "$@"', "sh", ...command];
	const { error, status, stderr, stdout } = spawnSync(file, rest, {
		encoding: "utf8",
		env: profile ? { ...process.env, AWS_PROFILE: profile } : process.env,
		input: input ?? "",
	});
	if (error) throw new Error(`AWS CLIを起動できません（${error.message}）`);
	if (status !== 0) {
		// 権限のエラー文には、アカウントIDが入る
		const reason = stderr.trim().replace(/\b\d{12}\b/g, "<アカウントID>");
		const hint = profile
			? `\n認証の期限切れなら aws sso login --profile ${profile} を実行します`
			: "";
		throw new Error(`SSMを使えません: ${reason}${hint}`);
	}
	return JSON.parse(stdout);
}

export function fetchValues(
	environment: string,
	service: string,
	names: string[],
): Record<string, string> {
	const path = `/${app}/${environment}/${service}`;
	const values: Record<string, string> = {};
	for (let i = 0; i < names.length; i += MAX_NAMES) {
		const chunk = names
			.slice(i, i + MAX_NAMES)
			.map((name) => `${path}/${name}`);
		for (const { Name, Value, Type } of ssm([
			...["get-parameters", "--with-decryption", "--names", ...chunk],
		]).Parameters) {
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

export function putValue(
	environment: string,
	id: string,
	value: string,
	{ secret, keepExisting }: { secret: boolean; keepExisting?: boolean },
): string {
	const path = `/${app}/${environment}/${id}`;
	// 復号しないので、登録済みの秘密の値は読まない
	const [old] = ssm(["get-parameters", "--names", path]).Parameters;
	if (old && keepExisting) return "登録済み";
	const type = old?.Type ?? (secret ? "SecureString" : "String");
	ssm(
		[
			...["put-parameter", "--name", path, "--type", type],
			...["--value", "file:///dev/stdin", ...(old ? ["--overwrite"] : [])],
		],
		value,
	);
	return old ? `更新（前の値は、SSMの履歴のバージョン${old.Version}）` : "追加";
}
