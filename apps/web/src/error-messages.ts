import {
	type ErrorCode,
	errorSchema,
	type FieldError,
	inputErrorSchema,
	toFieldErrors,
} from "contracts";
import { DetailedError } from "hono/client";
import { ZodError } from "zod";

const messages: Record<ErrorCode, string> = {
	invalid_input: "入力内容を確認してください",
	not_found: "見つかりませんでした",
	internal_error: "時間をおいて、もう一度お試しください",
};

const formats: Record<string, string> = {
	email: "メールアドレスの形で入力してください",
	url: "URLの形で入力してください",
	date: "日付を入力してください",
	year_required: "年を入力してください",
	month_required: "月を入力してください",
	invalid_date: "正しい日付を入力してください",
	future_date: "今日までの日付を入力してください",
	before_birth: "生年月日以後の日付を入力してください",
};

const responseBody = (error: unknown) =>
	error instanceof DetailedError ? error.detail?.data : undefined;

/** APIの呼び出しで起きたエラーを、画面に出す文に変える */
export function errorMessage(error: unknown) {
	const { data } = errorSchema.safeParse(responseBody(error));
	return messages[data?.code ?? "internal_error"];
}

/** 入力の誤りを、項目ごとの文に変える。送信の前のZodの誤りも、APIが返した誤りも渡せる */
export function fieldMessages(error: unknown) {
	const fields =
		error instanceof ZodError
			? toFieldErrors(error.issues)
			: (inputErrorSchema.safeParse(responseBody(error)).data?.fields ?? []);
	const result: Record<string, string> = {};
	for (const field of fields)
		result[field.path.join(".")] ??= fieldMessage(field);
	return result;
}

function fieldMessage(field: FieldError) {
	const { code, origin, format, minimum, maximum, inclusive } = field;
	if (code === "too_small" && minimum !== undefined) {
		if (origin === "string")
			return minimum === 1
				? "入力してください"
				: `${minimum}文字以上で入力してください`;
		if (origin === "array") return `${minimum}件以上選んでください`;
		if (origin === "number" || origin === "int")
			return inclusive
				? `${minimum}以上の数を入力してください`
				: `${minimum}より大きい数を入力してください`;
	}
	if (code === "too_big" && maximum !== undefined) {
		if (origin === "string") return `${maximum}文字以内で入力してください`;
		if (origin === "array") return `${maximum}件以内で選んでください`;
		if (origin === "number" || origin === "int")
			return inclusive
				? `${maximum}以下の数を入力してください`
				: `${maximum}より小さい数を入力してください`;
	}
	return formats[format ?? ""] ?? "正しく入力してください";
}
