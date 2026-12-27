import { serveStatic } from "@hono/node-server/serve-static";
import { type Context, Hono } from "hono";

const cacheControl = (value: string) => (_path: string, c: Context) =>
	c.header("Cache-Control", value);

const checkEveryTime = cacheControl("no-cache");
const keepOneYear = cacheControl("public, max-age=31536000, immutable");

/** SPAとしてビルドした画面を返す */
export function webFiles(dir: string) {
	return new Hono()
		.use("/assets/*", serveStatic({ root: dir, onFound: keepOneYear }))
		.all("/assets/*", (c) => c.notFound())
		.use(serveStatic({ root: dir, onFound: checkEveryTime }))
		.use(serveStatic({ path: `${dir}/_shell.html`, onFound: checkEveryTime }));
}
