import { loadEnv } from "utils/load-env";
import { connect, type Db } from "../src/client.ts";
import { databaseEnvSchema } from "../src/database-env-schema.ts";

/** 上から順に動かす。ほかのテーブルを参照するものは、参照先より後に書く */
const seeds: ((db: Db) => Promise<unknown>)[] = [];

const db = connect(loadEnv(databaseEnvSchema).DATABASE_URL);
for (const seed of seeds) await seed(db);
await db.$client.end();
