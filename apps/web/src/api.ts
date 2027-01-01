import type { AppType } from "api/app";
import { hc } from "hono/client";

/** APIの返事を待つ時間（ミリ秒）。過ぎたら通信をやめ、通信の失敗と同じに扱う */
export const API_TIMEOUT_MS = 5000;

function fetchWithTimeout(input: RequestInfo | URL, init?: RequestInit) {
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), API_TIMEOUT_MS);
	return fetch(input, { ...init, signal: controller.signal }).finally(() =>
		clearTimeout(timer),
	);
}

export const { api } = hc<AppType>("/", { fetch: fetchWithTimeout });
