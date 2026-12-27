import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tableNames } from "db";
import { startTestDb } from "db/testing";
import { createApp } from "../../src/app.ts";
import { apiDocs } from "./api.ts";
import { databaseDocs } from "./database.ts";
import type { Files } from "./markdown.ts";

export const DOCS_DIR = join(import.meta.dirname, "../../../../docs");

export async function docs(): Promise<Files> {
	await using testDb = await startTestDb();
	return {
		...(await apiDocs(createApp(testDb.db))),
		...(await databaseDocs(testDb.db, tableNames)),
	};
}

if (import.meta.main) {
	const files = await docs();
	for (const dir of ["api", "database"]) {
		rmSync(join(DOCS_DIR, dir), { recursive: true, force: true });
		mkdirSync(join(DOCS_DIR, dir));
	}
	for (const [path, text] of Object.entries(files)) {
		writeFileSync(join(DOCS_DIR, path), text);
	}
}
