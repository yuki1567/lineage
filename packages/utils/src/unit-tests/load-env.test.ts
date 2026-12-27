import { expect, test } from "vitest";
import { z } from "zod";
import { loadEnv } from "../load-env.ts";

const schema = z.object({
	TOKEN: z.string().min(1),
	LIMIT: z.coerce.number().default(10),
});

test("文字列を型に変換し、省いた値は既定値になる", () => {
	expect(loadEnv(schema, { TOKEN: "a", LIMIT: "5" })).toEqual({
		TOKEN: "a",
		LIMIT: 5,
	});
	expect(loadEnv(schema, { TOKEN: "a" }).LIMIT).toBe(10);
});

test("不足と不正な値をまとめて知らせ、値は出さない", () => {
	const load = () => loadEnv(schema, { LIMIT: "himitsu" });
	expect(load).toThrow(/TOKEN.*LIMIT/);
	expect(load).not.toThrow(/himitsu/);
});
