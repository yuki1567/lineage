import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { inputErrorSchema } from "contracts";
import { tableNames } from "db";
import { startTestDb } from "db/testing";
import { sql } from "drizzle-orm";
import { Hono } from "hono";
import { describeRoute, resolver } from "hono-openapi";
import { expect, test } from "vitest";
import { z } from "zod";
import { validate } from "../../../src/middleware/validate.ts";
import { apiDocs } from "../api.ts";
import { databaseDocs } from "../database.ts";
import { DOCS_DIR, docs } from "../index.ts";

test("docs/api と docs/database がコードと一致する", async () => {
	const saved = globSync("{api,database}/**/*.*", { cwd: DOCS_DIR });
	expect(
		Object.fromEntries(
			saved.map((path) => [path, readFileSync(join(DOCS_DIR, path), "utf8")]),
		),
		"一覧が古くなっています。pnpm docs:update で更新してください",
	).toEqual(await docs());
});

test("APIの資料に、入力の決まり、返す項目、エラーが載る", async () => {
	const json = (schema: z.ZodType) => ({
		"application/json": { schema: resolver(schema) },
	});
	const app = new Hono().post(
		"/api/items",
		describeRoute({
			summary: "品物追加",
			responses: {
				201: {
					description: "追加した品物",
					content: json(z.object({ id: z.uuid() })),
				},
				400: {
					description: "入力の誤り",
					content: json(inputErrorSchema),
				},
			},
		}),
		validate("json", z.object({ name: z.string().min(1).max(20) })),
		(c) => c.body(null, 201),
	);

	const files = await apiDocs(app);
	expect(Object.keys(files)).toEqual(["api/items.md"]);
	const text = files["api/items.md"];
	expect(text).toContain("## 品物追加\n\n`POST /api/items`");
	expect(text).toContain("| name | string | ○ | 1〜20文字 |  |");
	expect(text).toContain("| id | uuid | ○ |  |");
	expect(text).toContain(
		'| 400 | 入力の誤り | `{ code: "invalid_input"; fields?: FieldError[] }` |',
	);
});

test("DBの資料に、列、制約、INDEXが載る", async () => {
	await using testDb = await startTestDb();
	const { db } = testDb;
	// アプリのテーブルと重ならない名前にする
	await db.execute(
		sql`create table docs_test_items (id uuid primary key, name text default 'a')`,
	);
	await db.execute(
		sql`create index docs_test_items_name on docs_test_items (name)`,
	);

	const files = await databaseDocs(db, {
		...tableNames,
		docs_test_items: "品物",
	});
	expect(Object.keys(files)).toContain("database/docs_test_items.md");
	const text = files["database/docs_test_items.md"];
	expect(text).toContain("# 品物");
	expect(text).toContain("| id | uuid |  |  | 主キー |");
	expect(text).toContain("| name | text | 可 | 'a'::text |  |");
	expect(text).toContain("- `docs_test_items_name`：`(name)`");
	await expect(databaseDocs(db, tableNames)).rejects.toThrow(
		/docs_test_items の日本語名/,
	);
});
