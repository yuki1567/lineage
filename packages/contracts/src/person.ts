import { z } from "zod";

export const sexSchema = z.enum(["male", "female", "unknown"]);
export const personStatusSchema = z.enum(["active", "deleted"]);
export const lifeStatusSchema = z.enum(["living", "deceased", "unknown"]);

/** 分からない部分は null にする。日付全体がなければ、日付そのものを null にする */
export const dateParts = z.object({
	year: z.int().nullable(),
	month: z.int().nullable(),
	day: z.int().nullable(),
});
type DateParts = z.infer<typeof dateParts>;

/** 日付の誤りの種類。`FieldError` の `format` に入れて、画面が文に変える */
export const dateErrorFormats = [
	"year_required",
	"month_required",
	"invalid_date",
	"future_date",
	"before_birth",
] as const;
export type DateErrorFormat = (typeof dateErrorFormats)[number];

function daysInMonth(year: number, month: number) {
	if (month === 2)
		return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 29 : 28;
	return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

/** 「—」のように、年も月も日もない日付は、日付がないものとして扱う */
const isEmpty = (date: DateParts | null): date is null =>
	date === null ||
	(date.year === null && date.month === null && date.day === null);

/** 今日より後かどうか。分かっている部分だけで比べる */
function isFuture(date: DateParts, today: DateParts) {
	if (date.year === null || today.year === null) return false;
	if (date.year !== today.year) return date.year > today.year;
	if (date.month === null || today.month === null) return false;
	if (date.month !== today.month) return date.month > today.month;
	if (date.day === null || today.day === null) return false;
	return date.day > today.day;
}

/** 前後が決まらないときは false。`a` が `b` より前なら true */
function isBefore(a: DateParts, b: DateParts) {
	for (const key of ["year", "month", "day"] as const) {
		const x = a[key];
		const y = b[key];
		if (x === null || y === null) return false;
		if (x !== y) return x < y;
	}
	return false;
}

/** 誤りがあれば、表の上から順に確かめた最初の1つだけを返す */
function dateError(
	date: DateParts | null,
	today?: () => DateParts,
): DateErrorFormat | undefined {
	if (isEmpty(date)) return undefined;
	const { year, month, day } = date;
	if (year === null) return "year_required";
	if (month === null && day !== null) return "month_required";
	if (year < 1) return "invalid_date";
	if (month !== null && (month < 1 || month > 12)) return "invalid_date";
	if (
		day !== null &&
		month !== null &&
		(day < 1 || day > daysInMonth(year, month))
	)
		return "invalid_date";
	if (today && isFuture(date, today())) return "future_date";
	return undefined;
}

const addDateIssue = (ctx: z.RefinementCtx, format: DateErrorFormat) =>
	ctx.addIssue({ code: "invalid_format", format, input: "", continue: true });

/**
 * 人物1人分の完全な状態。画面もAPIも使う。
 * `today` を渡したときだけ、未来の日付を誤りにする（画面もAPIも、日本時間の今日を渡す）
 */
export function personInputSchema(today?: () => DateParts) {
	const date = dateParts.nullable().superRefine((value, ctx) => {
		const format = dateError(value, today);
		if (format) addDateIssue(ctx, format);
	});
	return z
		.object({
			status: personStatusSchema,
			fullName: z.string().trim().min(1).max(100),
			sex: sexSchema,
			lifeStatus: lifeStatusSchema,
			birthDate: date,
			deathDate: date,
		})
		.superRefine((person, ctx) => {
			if (person.lifeStatus !== "deceased" && !isEmpty(person.deathDate))
				ctx.addIssue({ code: "custom", path: ["deathDate"] });
			const { birthDate, deathDate } = person;
			if (
				!isEmpty(birthDate) &&
				!isEmpty(deathDate) &&
				!dateError(birthDate, today) &&
				!dateError(deathDate, today) &&
				isBefore(deathDate, birthDate)
			)
				ctx.addIssue({
					code: "invalid_format",
					format: "before_birth" satisfies DateErrorFormat,
					input: "",
					path: ["deathDate"],
				});
		});
}
export type PersonInput = z.input<ReturnType<typeof personInputSchema>>;

export const personIdSchema = z.uuid({ version: "v4" });
