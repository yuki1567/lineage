import type { AppType } from "api/app";
import { hc } from "hono/client";

/** APIの返事を待つ時間（ミリ秒）。過ぎたら通信をやめ、通信の失敗と同じに扱う */
export const API_TIMEOUT_MS = 5000;

const NO_BODY_STATUS = [101, 204, 205, 304];

// ヘッダーだけで止まる返事でも待ち続けないよう、本文を読み終えるまでタイマーを残す
async function fetchWithTimeout(input: RequestInfo | URL, init?: RequestInit) {
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), API_TIMEOUT_MS);
	try {
		const response = await fetch(input, {
			...init,
			signal: controller.signal,
		});
		const body = NO_BODY_STATUS.includes(response.status)
			? null
			: await response.arrayBuffer();
		return new Response(body, {
			status: response.status,
			statusText: response.statusText,
			headers: response.headers,
		});
	} finally {
		clearTimeout(timer);
	}
}

export const { api } = hc<AppType>("/", { fetch: fetchWithTimeout });
