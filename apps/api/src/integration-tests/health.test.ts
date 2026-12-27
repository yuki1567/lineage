import type { Db } from "db";
import { expect, test } from "vitest";
import { createApp } from "../app.ts";

test("ヘルスチェックは、DBを使わずに応答する", async () => {
	const app = createApp(undefined as unknown as Db);
	expect((await app.request("/api/health")).status).toBe(200);
});
