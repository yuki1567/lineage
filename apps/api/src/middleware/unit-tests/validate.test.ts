import { Hono } from "hono";
import { expect, test } from "vitest";
import { z } from "zod";
import { validate } from "../validate.ts";

const app = new Hono().post(
	"/",
	validate("json", z.object({ name: z.string().min(1).max(5) })),
	(c) => c.json(c.req.valid("json"), 201),
);
const post = (body: unknown) =>
	app.request("/", {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify(body),
	});

test("正しい入力だけを通し、誤りは項目と種類だけを付けて400を返す", async () => {
	expect((await post({ name: "a" })).status).toBe(201);

	const response = await post({ name: "himitsu" });
	expect(response.status).toBe(400);
	expect(await response.json()).toEqual({
		code: "invalid_input",
		fields: [
			{
				path: ["name"],
				code: "too_big",
				origin: "string",
				maximum: 5,
				inclusive: true,
			},
		],
	});
});
