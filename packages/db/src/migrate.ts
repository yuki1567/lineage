import { migrate } from "drizzle-orm/postgres-js/migrator";
import { loadEnv } from "utils/load-env";
import { connect, type Db } from "./client.ts";
import { databaseEnvSchema } from "./database-env-schema.ts";

export async function runMigrations(db: Db) {
	await migrate(db, {
		migrationsFolder: `${import.meta.dirname}/../migrations`,
	});
}

if (import.meta.main) {
	const db = connect(loadEnv(databaseEnvSchema).DATABASE_URL);
	await runMigrations(db);
	await db.$client.end();
}
