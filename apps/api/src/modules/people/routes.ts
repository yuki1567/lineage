import {
	inputErrorSchema,
	lifeStatusSchema,
	personIdSchema,
	personInputSchema,
	sexSchema,
	tokyoToday,
} from "contracts";
import { type Db, people } from "db";
import { asc, desc, eq, sql } from "drizzle-orm";
import { Hono } from "hono";
import { describeRoute, resolver } from "hono-openapi";
import { z } from "zod";
import { validate } from "../../middleware/validate.ts";

const dateResponse = z
	.object({
		year: z.int().nullable(),
		month: z.int().nullable(),
		day: z.int().nullable(),
	})
	.nullable();

const personResponse = z.object({
	id: z.uuid(),
	fullName: z.string(),
	sex: sexSchema,
	lifeStatus: lifeStatusSchema,
	birthDate: dateResponse,
	deathDate: dateResponse,
});

const json = (schema: z.ZodType) => ({
	"application/json": { schema: resolver(schema) },
});

/** 年、月、日がすべて空なら、日付全体がないものとして返す */
const toDate = (
	year: number | null,
	month: number | null,
	day: number | null,
) =>
	year === null && month === null && day === null ? null : { year, month, day };

/** 人物を読む処理。削除した人物は、ここで除く */
async function findPeople(db: Db) {
	const rows = await db
		.select()
		.from(people)
		.where(eq(people.status, "active"))
		.orderBy(desc(people.createdAt), asc(people.id));
	return rows.map((row) => ({
		id: row.id,
		fullName: row.fullName,
		sex: row.sex,
		lifeStatus: row.lifeStatus,
		birthDate: toDate(row.birthYear, row.birthMonth, row.birthDay),
		deathDate: toDate(row.deathYear, row.deathMonth, row.deathDay),
	}));
}

export function peopleRoutes(db: Db) {
	return new Hono()
		.get(
			"/",
			describeRoute({
				summary: "人物の一覧",
				description:
					"削除した人物を除く全員を、登録の新しい順に返す。0件のときは空の配列を返す。",
				responses: {
					200: {
						description: "人物の配列",
						content: json(z.array(personResponse)),
					},
				},
			}),
			async (c) => c.json(await findPeople(db)),
		)
		.put(
			"/:id",
			describeRoute({
				summary: "人物の登録、編集、削除",
				description:
					"1人分の完全な状態を受け取り、なければ追加し、あれば置き換える。削除は、`status` を `deleted` にして送る。ほかの人物には影響しない。",
				responses: {
					204: { description: "書き込んだ" },
					400: { description: "入力の誤り", content: json(inputErrorSchema) },
				},
			}),
			validate("param", z.object({ id: personIdSchema })),
			validate("json", personInputSchema(tokyoToday)),
			async (c) => {
				const { id } = c.req.valid("param");
				const { status, fullName, sex, lifeStatus, birthDate, deathDate } =
					c.req.valid("json");
				const values = {
					status,
					fullName,
					sex,
					lifeStatus,
					birthYear: birthDate?.year ?? null,
					birthMonth: birthDate?.month ?? null,
					birthDay: birthDate?.day ?? null,
					deathYear: deathDate?.year ?? null,
					deathMonth: deathDate?.month ?? null,
					deathDay: deathDate?.day ?? null,
				};
				await db
					.insert(people)
					.values({ id, ...values })
					.onConflictDoUpdate({
						target: people.id,
						set: { ...values, updatedAt: sql`now()` },
					});
				return c.body(null, 204);
			},
		);
}
