import { expect, test } from "vitest";
import { formatDate, lifeDates, lifeDatesText } from "../life-dates.ts";
import type { Person } from "../types.ts";

const date = (year: number, month: number | null, day: number | null) => ({
	year,
	month,
	day,
});
const person = (change: Partial<Person>): Person => ({
	id: "11111111-1111-4111-8111-111111111111",
	fullName: "見本",
	sex: "male",
	lifeStatus: "unknown",
	birthDate: null,
	deathDate: null,
	...change,
});

test.each([
	[date(1901, null, null), "1901年"],
	[date(1978, 4, null), "1978年4月"],
	[date(1908, 11, 3), "1908年11月3日"],
	[null, null],
])("日付 %j は %j と表す", (value, expected) => {
	expect(formatDate(value)).toBe(expected);
});

test.each([
	[
		"両方ある",
		{
			lifeStatus: "deceased",
			birthDate: date(1901, null, null),
			deathDate: date(1978, 4, null),
		},
		"1901年 〜 1978年4月",
	],
	[
		"生年月日だけ（故人）",
		{ lifeStatus: "deceased", birthDate: date(1908, 11, 3) },
		"1908年11月3日 〜 不明",
	],
	[
		"生年月日だけ（不明）",
		{ lifeStatus: "unknown", birthDate: date(1908, 11, 3) },
		"1908年11月3日 〜 不明",
	],
	[
		"没年月日だけ",
		{ lifeStatus: "deceased", deathDate: date(1978, 4, null) },
		"不明 〜 1978年4月",
	],
	[
		"存命は、右側を空ける",
		{ lifeStatus: "living", birthDate: date(1955, 7, 21) },
		"1955年7月21日 〜",
	],
	["どちらもない", { lifeStatus: "unknown" }, "—"],
	["存命でどちらもない", { lifeStatus: "living" }, "—"],
	["故人でどちらもない", { lifeStatus: "deceased" }, "—"],
] as [string, Partial<Person>, string][])("%s", (_, change, expected) => {
	expect(lifeDatesText(person(change))).toBe(expected);
});

test("「〜」の左右に分けて返す", () => {
	expect(
		lifeDates(person({ lifeStatus: "living", birthDate: date(1955, 7, 21) })),
	).toEqual({ from: "1955年7月21日", to: "" });
	expect(lifeDates(person({}))).toBeNull();
});
