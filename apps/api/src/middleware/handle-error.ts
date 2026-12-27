import type { ErrorCode } from "contracts";
import { DrizzleQueryError } from "drizzle-orm";
import type { ErrorHandler } from "hono";
import { HTTPException } from "hono/http-exception";

/** DBのエラー文には登録しようとした値が入るので、値のない項目だけを記録する */
function withoutValues(error: Error) {
	if (!(error instanceof DrizzleQueryError)) return error;
	const cause = error.cause as
		| { code?: string; constraint_name?: string }
		| undefined;
	return {
		message: "DBの操作に失敗しました",
		query: error.query,
		code: cause?.code,
		constraint: cause?.constraint_name,
		stack: error.stack?.match(/^ {4}at .*$/gm)?.join("\n"),
	};
}

/** どのAPIも処理しなかったエラーを、決まった形で返す */
export const handleError: ErrorHandler = (error, c) => {
	if (error instanceof HTTPException && error.status === 400)
		return c.json({ code: "invalid_input" satisfies ErrorCode }, 400);
	console.error(withoutValues(error));
	return c.json({ code: "internal_error" satisfies ErrorCode }, 500);
};
