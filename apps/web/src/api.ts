import { createIsomorphicFn } from "@tanstack/react-start";
import type { AppType } from "api/app";
import { hc } from "hono/client";
import { loadEnv } from "utils/load-env";
import { webEnvSchema } from "./config/web-env-schema.ts";

const apiFetch = createIsomorphicFn()
	.server((path: RequestInfo | URL, init?: RequestInit) => {
		const { API_URL } = loadEnv(webEnvSchema);
		return fetch(new URL(String(path), API_URL), init);
	})
	.client((path: RequestInfo | URL, init?: RequestInit) => fetch(path, init));

export const { api } = hc<AppType>("/", { fetch: apiFetch });
