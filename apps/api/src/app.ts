import type { ErrorCode } from "contracts";
import type { Db } from "db";
import { Hono } from "hono";
import { handleError } from "./middleware/handle-error.ts";
import { healthRoutes } from "./modules/health/routes.ts";
import { peopleRoutes } from "./modules/people/routes.ts";

// 画面側で型を使えるように、ルートはつなげて書く
export function createApp(db: Db) {
	const app = new Hono()
		.basePath("/api")
		.route("/health", healthRoutes)
		.route("/people", peopleRoutes(db));
	app.all("*", (c) => c.json({ code: "not_found" satisfies ErrorCode }, 404));
	app.onError(handleError);
	return app;
}

export type AppType = ReturnType<typeof createApp>;
