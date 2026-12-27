import { inspect } from "node:util";
import type { Db } from "db";
import { startTestDb } from "db/testing";
import { sql } from "drizzle-orm";
import { Hono } from "hono";
import { expect, test, vi } from "vitest";
import { createApp } from "../app.ts";
import { handleError } from "../middleware/handle-error.ts";

test.each(["/api", "/api/no-such"])(
	"%s は、画面の枠ではなくエラーコードを返す",
	async (path) => {
		const web = new Hono().get("*", (c) => c.html("枠"));
		const app = new Hono()
			.route("/", createApp(undefined as unknown as Db))
			.route("/", web);
		const response = await app.request(path);
		expect(response.status).toBe(404);
		expect(await response.json()).toEqual({ code: "not_found" });
	},
);

test("DBの失敗は、登録しようとした値を記録に残さない", async () => {
	await using testDb = await startTestDb();
	const { db } = testDb;
	await db.execute(sql`create table error_test (name text primary key)`);
	const insert = () =>
		db.execute(sql`insert into error_test values (${"himitsu"})`);
	await insert();
	const app = new Hono().get("/", async (c) => c.json(await insert()));
	app.onError(handleError);

	const log = vi.spyOn(console, "error").mockReturnValue();
	expect((await app.request("/")).status).toBe(500);
	const logged = inspect(log.mock.lastCall, { depth: null });
	expect(logged).toContain("insert into error_test values ($1)");
	expect(logged).toContain("23505");
	expect(logged).toContain("error_test_pkey");
	expect(logged).toContain("error-handling.test.ts");
	expect(logged).not.toContain("himitsu");
});
