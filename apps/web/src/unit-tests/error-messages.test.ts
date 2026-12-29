import type { AppType } from "api/app";
import { toFieldErrors } from "contracts";
import { hc, parseResponse } from "hono/client";
import { expect, test } from "vitest";
import { z } from "zod";
import { errorMessage, fieldMessages } from "../error-messages.ts";

const callApi = (response: Response) => {
	const { api } = hc<AppType>("http://test", { fetch: async () => response });
	return parseResponse(api.health.$get());
};
const failWith = (response: Response) => callApi(response).catch(errorMessage);

test("APIのエラーコードを、画面に出す文に変える", async () => {
	const response = Response.json({ code: "invalid_input" }, { status: 400 });
	expect(await failWith(response)).toBe("入力内容を確認してください");
});

test.each([
	["一覧にないコード", Response.json({ code: "no_such" }, { status: 400 })],
	["コードのない応答", new Response("Bad Gateway", { status: 502 })],
])("%sは、共通の文にする", async (_, response) => {
	expect(await failWith(response)).toBe("時間をおいて、もう一度お試しください");
});

test("通信の失敗は、共通の文にする", () => {
	expect(errorMessage(new TypeError("fetch failed"))).toBe(
		"時間をおいて、もう一度お試しください",
	);
});

test.each([
	["空", z.string().min(1), "", "入力してください"],
	["短い", z.string().min(8), "a", "8文字以上で入力してください"],
	["長い", z.string().max(3), "abcd", "3文字以内で入力してください"],
	["小さい数", z.int().min(1), 0, "1以上の数を入力してください"],
	["0以下", z.number().positive(), 0, "0より大きい数を入力してください"],
	["大きい数", z.number().max(9), 10, "9以下の数を入力してください"],
	["上限と同じ数", z.number().lt(9), 9, "9より小さい数を入力してください"],
	["少ない", z.array(z.string()).min(1), [], "1件以上選んでください"],
	["多い", z.array(z.string()).max(1), ["a", "b"], "1件以内で選んでください"],
	["メール", z.email(), "a", "メールアドレスの形で入力してください"],
	["URL", z.url(), "a", "URLの形で入力してください"],
	["日付", z.iso.date(), "a", "日付を入力してください"],
	["項目がない", z.string(), undefined, "正しく入力してください"],
])(
	"入力の誤り（%s）は、送信の前もAPIから返ったときも、同じ文にする",
	async (_, schema, value, message) => {
		const { error } = z
			.object({ item: z.object({ value: schema }) })
			.safeParse({ item: { value } });
		const response = Response.json(
			{ code: "invalid_input", fields: toFieldErrors(error?.issues) },
			{ status: 400 },
		);
		const expected = { "item.value": message };
		expect(fieldMessages(error)).toEqual(expected);
		expect(await callApi(response).catch(fieldMessages)).toEqual(expected);
	},
);

test("項目の分からないエラーは、項目ごとの文を作らない", async () => {
	const response = Response.json({ code: "invalid_input" }, { status: 400 });
	expect(await callApi(response).catch(fieldMessages)).toEqual({});
	expect(fieldMessages(new TypeError("fetch failed"))).toEqual({});
});

test.each([
	["year_required", "年を入力してください"],
	["month_required", "月を入力してください"],
	["invalid_date", "正しい日付を入力してください"],
	["future_date", "今日までの日付を入力してください"],
	["before_birth", "生年月日以後の日付を入力してください"],
])("日付の誤り（%s）は、決めた文にする", async (format, message) => {
	const issue = { path: ["birthDate"], code: "invalid_format", format };
	const response = Response.json(
		{ code: "invalid_input", fields: [issue] },
		{ status: 400 },
	);
	expect(await callApi(response).catch(fieldMessages)).toEqual({
		birthDate: message,
	});
});
