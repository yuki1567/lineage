import { Hono } from "hono";
import { expect, test, vi } from "vitest";
import { z } from "zod";
import { handleError } from "../handle-error.ts";
import { validate } from "../validate.ts";

const app = new Hono()
	.get("/", () => {
		throw new Error("himitsu");
	})
	.post("/", validate("json", z.object({})), (c) => c.body(null, 201));
app.onError(handleError);

test("予想外のエラーは記録に残し、中身を返さない", async () => {
	const log = vi.spyOn(console, "error").mockReturnValue();
	const response = await app.request("/");
	expect(response.status).toBe(500);
	expect(await response.json()).toEqual({ code: "internal_error" });
	expect(log).toHaveBeenCalledWith(new Error("himitsu"));
});

test("JSONとして読めない入力は、入力の誤りにする", async () => {
	const response = await app.request("/", {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: "{",
	});
	expect(response.status).toBe(400);
	expect(await response.json()).toEqual({ code: "invalid_input" });
});
