import { expect, test } from "vitest";
import { toFieldErrors } from "../errors.ts";
import { personInputSchema } from "../person.ts";

const none = { year: null, month: null, day: null };
const person = (change: object = {}) => ({
	status: "active",
	fullName: "見本 太郎",
	sex: "male",
	lifeStatus: "living",
	birthDate: null,
	deathDate: null,
	...change,
});
const today = () => ({ year: 2026, month: 12, day: 29 });
const errorsOf = (value: unknown, withToday = true) => {
	const result = personInputSchema(withToday ? today : undefined).safeParse(
		value,
	);
	return result.success
		? []
		: toFieldErrors(result.error.issues).map(({ path, code, format }) => ({
				path: path.join("."),
				code,
				format,
			}));
};

test.each([
	["前後の空白を取り除く", "  見本 太郎 ", "見本 太郎"],
	["全角の空白も取り除く", "　見本　", "見本"],
	["100文字は通る", "あ".repeat(100), "あ".repeat(100)],
])("氏名：%s", (_, fullName, saved) => {
	const result = personInputSchema().parse(person({ fullName }));
	expect(result.fullName).toBe(saved);
});

test.each([
	["空", "", "too_small"],
	["空白だけ", " 　 ", "too_small"],
	["101文字", "あ".repeat(101), "too_big"],
])("氏名が%sのときは誤りにする", (_, fullName, code) => {
	expect(errorsOf(person({ fullName }))).toEqual([
		{ path: "fullName", code, format: undefined },
	]);
});

test.each([
	["年だけ", { year: 1901, month: null, day: null }],
	["年と月だけ", { year: 1978, month: 4, day: null }],
	["年月日", { year: 2024, month: 2, day: 29 }],
	["3つとも空", none],
	["今日", { year: 2026, month: 12, day: 29 }],
	["今月", { year: 2026, month: 12, day: null }],
])("日付：%sは通る", (_, birthDate) => {
	expect(errorsOf(person({ birthDate }))).toEqual([]);
});

const date = (
	year: number | null,
	month: number | null,
	day: number | null,
) => ({
	year,
	month,
	day,
});
test.each([
	["年がない", date(null, 4, null), "year_required"],
	["日だけで年もない", date(null, null, 3), "year_required"],
	["日だけで月がない", date(1901, null, 3), "month_required"],
	["2月30日", date(1901, 2, 30), "invalid_date"],
	["平年の2月29日", date(2023, 2, 29), "invalid_date"],
	["100で割れる年の2月29日", date(1900, 2, 29), "invalid_date"],
	["13月", date(1901, 13, null), "invalid_date"],
	["0日", date(1901, 1, 0), "invalid_date"],
	["0月", date(1901, 0, null), "invalid_date"],
	["32日", date(1901, 1, 32), "invalid_date"],
	["30日までの月の31日", date(1901, 4, 31), "invalid_date"],
	["400で割れる年でない2月29日（2100年）", date(2100, 2, 29), "invalid_date"],
	["年が0", date(0, null, null), "invalid_date"],
	["年が負", date(-1, null, null), "invalid_date"],
	["来年", date(2027, null, null), "future_date"],
	["来月", date(2027, 1, null), "future_date"],
	["明日", date(2026, 12, 30), "future_date"],
	["今月の来月以降の日", date(2026, 12, 31), "future_date"],
])("日付：%sは%sの誤りにする", (_, birthDate, format) => {
	expect(errorsOf(person({ birthDate }))).toEqual([
		{ path: "birthDate", code: "invalid_format", format },
	]);
});

test("未来の日付は、今日を渡さなければ確かめない", () => {
	expect(
		errorsOf(person({ birthDate: date(2999, null, null) }), false),
	).toEqual([]);
});

test("1つの日付に誤りが重なったら、表の上にあるものだけを返す", () => {
	// 日だけで月がなく、年も0
	expect(errorsOf(person({ birthDate: date(0, null, 31) }))).toEqual([
		{ path: "birthDate", code: "invalid_format", format: "month_required" },
	]);
	// 存在しない日付で、未来でもある
	expect(errorsOf(person({ birthDate: date(2999, 2, 30) }))).toEqual([
		{ path: "birthDate", code: "invalid_format", format: "invalid_date" },
	]);
});

test("氏名と日付の誤りは、一緒に返す", () => {
	expect(
		errorsOf(person({ fullName: "", birthDate: date(1901, 2, 30) })).map(
			(error) => error.path,
		),
	).toEqual(["fullName", "birthDate"]);
});

const deceased = (birthDate: unknown, deathDate: unknown) =>
	person({ lifeStatus: "deceased", birthDate, deathDate });
test.each([
	["年が前", date(1950, null, null), date(1949, 12, 31)],
	["月が前", date(1950, 5, null), date(1950, 4, null)],
	["日が前", date(1950, 5, 10), date(1950, 5, 9)],
	[
		"生年月日に年だけ、没年月日が前の年",
		date(1950, null, null),
		date(1949, 1, 1),
	],
])("没年月日が生年月日より前：%s", (_, birthDate, deathDate) => {
	expect(errorsOf(deceased(birthDate, deathDate))).toEqual([
		{ path: "deathDate", code: "invalid_format", format: "before_birth" },
	]);
});

test.each([
	["同じ日", date(1950, 5, 10), date(1950, 5, 10)],
	["前後が決まらない（年と年月）", date(1950, null, null), date(1950, 3, null)],
	["前後が決まらない（年月と年）", date(1950, 5, null), date(1950, null, null)],
	["前後が決まらない（月と月日）", date(1950, 3, null), date(1950, 3, 1)],
	["後", date(1950, 5, 10), date(1950, 5, 11)],
	["生年月日がない", null, date(1900, null, null)],
])("没年月日が生年月日以後として扱えるもの：%s", (_, birthDate, deathDate) => {
	expect(errorsOf(deceased(birthDate, deathDate))).toEqual([]);
});

test("生年月日に誤りがあるときは、没年月日を比べない", () => {
	expect(errorsOf(deceased(date(1950, 2, 30), date(1900, null, null)))).toEqual(
		[{ path: "birthDate", code: "invalid_format", format: "invalid_date" }],
	);
});

test.each(["living", "unknown"])(
	"存命状況が%sなのに没年月日があれば、誤りにする",
	(lifeStatus) => {
		expect(
			errorsOf(person({ lifeStatus, deathDate: date(1978, null, null) })),
		).toEqual([{ path: "deathDate", code: "custom", format: undefined }]);
	},
);

test("存命状況が故人以外でも、空の没年月日は通る", () => {
	expect(errorsOf(person({ deathDate: none }))).toEqual([]);
});

test("項目が足りないときは、誤りにする", () => {
	const { sex: _, ...rest } = person();
	expect(errorsOf(rest).map((error) => error.path)).toEqual(["sex"]);
});

test.each(["active", "deleted"])("status は %s を通す", (status) => {
	expect(errorsOf(person({ status }))).toEqual([]);
});

test.each([undefined, "", "archived", "Active", 1, null])(
	"status がないか、決めた値でなければ、誤りにする（%s）",
	(status) => {
		const value = { ...person(), status };
		if (status === undefined) delete (value as { status?: unknown }).status;
		expect(errorsOf(value).map((e) => e.path)).toEqual(["status"]);
	},
);
