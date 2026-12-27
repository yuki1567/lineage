import { serve } from "@hono/node-server";
import { connect } from "db";
import { Hono } from "hono";
import { loadEnv } from "utils/load-env";
import { createApp } from "./app.ts";
import { serverEnvSchema } from "./config/server-env-schema.ts";
import { webFiles } from "./spa/web-files.ts";

const env = loadEnv(serverEnvSchema);
const db = connect(env.DATABASE_URL);
const app = new Hono().route("/", createApp(db));
if (env.WEB_DIR) app.route("/", webFiles(env.WEB_DIR));

const server = serve(
	{
		fetch: app.fetch,
		port: env.PORT,
	},
	({ port }) => console.log(`ポート${port}で起動しました`),
);

process.once("SIGTERM", () => server.close(() => db.$client.end()));
