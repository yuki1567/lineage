import { afterEach, expect, test, vi } from "vitest";
import { tokyoToday } from "../today.ts";

afterEach(() => vi.useRealTimers());

test.each([
	[
		"UTCで日付が変わる前でも、日本時間ではもう翌日",
		"2026-12-28T15:30:00Z",
		2026,
		12,
		29,
	],
	["日本時間の日付が変わる直前", "2026-12-29T14:59:59Z", 2026, 12, 29],
	["日本時間の日付が変わった直後", "2026-12-29T15:00:00Z", 2026, 12, 30],
	["年をまたぐ", "2026-12-31T15:00:00Z", 2027, 1, 1],
])("%s", (_, now, year, month, day) => {
	vi.useFakeTimers({ toFake: ["Date"], now: new Date(now) });
	expect(tokyoToday()).toEqual({ year, month, day });
});
