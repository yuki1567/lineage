import { startTestDb } from "db/testing";
import { sql } from "drizzle-orm";
import { afterEach, expect, test, vi } from "vitest";
import { createApp } from "../app.ts";

afterEach(() => vi.useRealTimers());

const date = (year: number, month: number | null, day: number | null) => ({
	year,
	month,
	day,
});
const body = (change: object = {}) => ({
	status: "active",
	fullName: "見本 太郎",
	sex: "male",
	lifeStatus: "living",
	birthDate: null,
	deathDate: null,
	...change,
});
/** 一覧が返す形。`status` は入らない */
const shown = (id: string, value: object) => {
	const { status: _, ...rest } = value as { status?: string };
	return { id, ...rest };
};
type Person = { id: string; fullName: string; [key: string]: unknown };
type InputError = {
	code: string;
	fields: { path: string[]; format?: string }[];
};
const errorOf = async (response: Response) =>
	(await response.json()) as InputError;
const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";

async function setup() {
	const testDb = await startTestDb();
	const app = createApp(testDb.db);
	const put = (id: string, value: unknown) =>
		app.request(`/api/people/${id}`, {
			method: "PUT",
			headers: { "content-type": "application/json" },
			body: JSON.stringify(value),
		});
	const list = async () =>
		(await (await app.request("/api/people")).json()) as Person[];
	return { testDb, put, list };
}

test("0件のときは、空の配列を返す", async () => {
	const { testDb, list } = await setup();
	await using _ = testDb;
	expect(await list()).toEqual([]);
});

test("登録した人物を、登録の新しい順に返す", async () => {
	const { testDb, put, list } = await setup();
	await using _ = testDb;
	const first = body({
		fullName: "見本 太郎",
		lifeStatus: "deceased",
		birthDate: date(1901, null, null),
		deathDate: date(1978, 4, null),
	});
	expect((await put(A, first)).status).toBe(204);
	expect(
		(await put(B, body({ fullName: "ミホン", sex: "unknown" }))).status,
	).toBe(204);
	expect(await list()).toEqual([
		shown(B, body({ fullName: "ミホン", sex: "unknown" })),
		shown(A, first),
	]);
});

test("同じidで2回送ると、人物は1人のまま2回目の内容に置き換わり、並び順は変わらない", async () => {
	const { testDb, put, list } = await setup();
	await using _ = testDb;
	await put(A, body({ fullName: "最初" }));
	await put(B, body({ fullName: "あと" }));
	const before = await testDb.db.query.people.findMany();
	await new Promise((resolve) => setTimeout(resolve, 10));

	const second = body({
		fullName: "置き換え",
		sex: "female",
		birthDate: date(1950, 5, 1),
	});
	expect((await put(A, second)).status).toBe(204);
	expect(await list()).toEqual([
		shown(B, body({ fullName: "あと" })),
		shown(A, second),
	]);

	const after = await testDb.db.query.people.findMany();
	const row = (rows: typeof before) => rows.find((r) => r.id === A);
	expect(row(after)?.createdAt).toEqual(row(before)?.createdAt);
	expect(row(after)?.updatedAt.getTime()).toBeGreaterThan(
		row(before)?.updatedAt.getTime() ?? 0,
	);
});

test("同じ内容を2回送っても、人物は1人のまま", async () => {
	const { testDb, put, list } = await setup();
	await using _ = testDb;
	await put(A, body());
	await put(A, body());
	expect(await list()).toHaveLength(1);
});

test("同じ氏名の人物も登録できる", async () => {
	const { testDb, put, list } = await setup();
	await using _ = testDb;
	await put(A, body());
	await put(B, body());
	expect(await list()).toHaveLength(2);
});

test("氏名は、前後の空白を取り除いて保存する", async () => {
	const { testDb, put, list } = await setup();
	await using _ = testDb;
	await put(A, body({ fullName: "　 見本 太郎  " }));
	expect((await list())[0]?.fullName).toBe("見本 太郎");
});

test.each([
	["空", ""],
	["空白だけ", "  　"],
	["101文字", "あ".repeat(101)],
])("氏名が%sなら、保存せずに400を返す", async (_, fullName) => {
	const { testDb, put, list } = await setup();
	await using _db = testDb;
	const response = await put(A, body({ fullName }));
	expect(response.status).toBe(400);
	const { code, fields } = await errorOf(response);
	expect(code).toBe("invalid_input");
	expect(fields[0]?.path).toEqual(["fullName"]);
	expect(await list()).toEqual([]);
});

test("氏名が100文字なら登録できる", async () => {
	const { testDb, put } = await setup();
	await using _ = testDb;
	expect((await put(A, body({ fullName: "あ".repeat(100) }))).status).toBe(204);
});

test("日付が年だけ、年と月だけでも登録できる", async () => {
	const { testDb, put, list } = await setup();
	await using _ = testDb;
	await put(
		A,
		body({
			lifeStatus: "deceased",
			birthDate: date(1901, null, null),
			deathDate: date(1978, 4, null),
		}),
	);
	const [person] = await list();
	expect(person?.birthDate).toEqual(date(1901, null, null));
	expect(person?.deathDate).toEqual(date(1978, 4, null));
});

test("すべて空の日付は、日付がないものとして保存する", async () => {
	const { testDb, put, list } = await setup();
	await using _ = testDb;
	const empty = { year: null, month: null, day: null };
	await put(A, body({ birthDate: empty }));
	expect((await list())[0]?.birthDate).toBeNull();
});

test.each([
	["年がない", { year: null, month: 4, day: null }, "year_required"],
	["月がない", date(1901, null, 3), "month_required"],
	["存在しない日付", date(1901, 2, 30), "invalid_date"],
	["年が0", date(0, null, null), "invalid_date"],
])("生年月日が%sなら、400で種類を返す", async (_, birthDate, format) => {
	const { testDb, put, list } = await setup();
	await using _db = testDb;
	const response = await put(A, body({ birthDate }));
	expect(response.status).toBe(400);
	const { fields } = await errorOf(response);
	expect(fields).toEqual([
		expect.objectContaining({ path: ["birthDate"], format }),
	]);
	expect(await list()).toEqual([]);
});

test("生年月日より前の没年月日は400、同じ日は登録できる", async () => {
	const { testDb, put } = await setup();
	await using _ = testDb;
	const deceased = (birthDate: unknown, deathDate: unknown) =>
		body({ lifeStatus: "deceased", birthDate, deathDate });
	const response = await put(A, deceased(date(1950, 5, 2), date(1950, 5, 1)));
	expect(response.status).toBe(400);
	expect((await errorOf(response)).fields).toEqual([
		expect.objectContaining({ path: ["deathDate"], format: "before_birth" }),
	]);
	expect(
		(await put(A, deceased(date(1950, 5, 1), date(1950, 5, 1)))).status,
	).toBe(204);
	expect(
		(await put(B, deceased(date(1950, null, null), date(1950, 3, null))))
			.status,
	).toBe(204);
});

test.each(["living", "unknown"])(
	"存命状況が%sなのに没年月日があれば、400で保存しない",
	async (lifeStatus) => {
		const { testDb, put, list } = await setup();
		await using _ = testDb;
		const response = await put(
			A,
			body({ lifeStatus, deathDate: date(1978, null, null) }),
		);
		expect(response.status).toBe(400);
		expect((await errorOf(response)).fields[0]?.path).toEqual(["deathDate"]);
		expect(await list()).toEqual([]);
	},
);

test("未来の日付は、日本時間の今日と比べて確かめる", async () => {
	const { testDb, put } = await setup();
	await using _ = testDb;
	const at = (iso: string) =>
		vi.useFakeTimers({ toFake: ["Date"], now: new Date(iso) });
	const status = async (birthDate: unknown) =>
		(await put(A, body({ birthDate }))).status;

	// 日本時間では、2026年12月29日の23:30
	at("2026-12-29T14:30:00Z");
	expect(await status(date(2026, 12, 29))).toBe(204);
	expect(await status(date(2026, 12, 30))).toBe(400);
	expect(await status(date(2026, 12, null))).toBe(204);
	expect(await status(date(2027, null, null))).toBe(400);

	// 日本時間では、翌日の0:30。UTCではまだ29日
	at("2026-12-29T15:30:00Z");
	expect(await status(date(2026, 12, 30))).toBe(204);
	expect(await status(date(2026, 12, 31))).toBe(400);

	const response = await put(A, body({ birthDate: date(2027, 1, null) }));
	expect((await errorOf(response)).fields).toEqual([
		expect.objectContaining({ path: ["birthDate"], format: "future_date" }),
	]);
});

test.each(["not-a-uuid", "11111111-1111-1111-8111-111111111111"])(
	"idがUUIDv4でなければ、400を返す（%s）",
	async (id) => {
		const { testDb, put, list } = await setup();
		await using _ = testDb;
		expect((await put(id, body())).status).toBe(400);
		expect((await put(id, body({ status: "deleted" }))).status).toBe(400);
		expect(await list()).toEqual([]);
		expect((await testDb.db.query.people.findMany()).length).toBe(0);
	},
);

test("項目が足りない本文は、400を返す", async () => {
	const { testDb, put } = await setup();
	await using _ = testDb;
	expect((await put(A, { fullName: "見本" })).status).toBe(400);
});

test("前後に空白を付けた100文字の氏名は、空白を除いてから数えるので登録できる", async () => {
	const { testDb, put, list } = await setup();
	await using _ = testDb;
	const name = "あ".repeat(100);
	expect((await put(A, body({ fullName: ` 　${name}　 ` }))).status).toBe(204);
	expect((await list())[0]?.fullName).toBe(name);
});

test.each([
	["小数", 1.5],
	["負の数", -1],
	["smallintに収まらない年", 32768],
	["桁の大きい年", 99999999999],
])("年が%sのときは、500ではなく400を返し、保存しない", async (_, year) => {
	const { testDb, put, list } = await setup();
	await using _db = testDb;
	const response = await put(
		A,
		body({ birthDate: { year, month: null, day: null } }),
	);
	expect(response.status).toBe(400);
	expect((await errorOf(response)).fields[0]?.path[0]).toBe("birthDate");
	expect(await list()).toEqual([]);
});

test.each([
	["年がない", { year: null, month: 4, day: null }, "year_required"],
	["月がない", date(1901, null, 3), "month_required"],
	["存在しない日付", date(1900, 2, 29), "invalid_date"],
	["未来の日付", date(2999, null, null), "future_date"],
])(
	"没年月日が%sなら、path が deathDate の400を返す",
	async (_, deathDate, format) => {
		const { testDb, put, list } = await setup();
		await using _db = testDb;
		const response = await put(A, body({ lifeStatus: "deceased", deathDate }));
		expect(response.status).toBe(400);
		expect((await errorOf(response)).fields).toEqual([
			expect.objectContaining({ path: ["deathDate"], format }),
		]);
		expect(await list()).toEqual([]);
	},
);

test("生年月日と没年月日の誤りは、それぞれの項目で一緒に返す", async () => {
	const { testDb, put } = await setup();
	await using _ = testDb;
	const response = await put(
		A,
		body({
			lifeStatus: "deceased",
			birthDate: date(1901, 2, 30),
			deathDate: date(2999, null, null),
		}),
	);
	expect(response.status).toBe(400);
	expect((await errorOf(response)).fields.map((f) => f.path.join("."))).toEqual(
		["birthDate", "deathDate"],
	);
});

test("同じidで送り直すと、日付や存命状況も2回目の内容に置き換わる", async () => {
	const { testDb, put, list } = await setup();
	await using _ = testDb;
	await put(
		A,
		body({
			lifeStatus: "deceased",
			birthDate: date(1901, 2, 3),
			deathDate: date(1978, 4, null),
		}),
	);
	const second = body({ lifeStatus: "unknown", sex: "unknown" });
	expect((await put(A, second)).status).toBe(204);
	expect(await list()).toEqual([shown(A, second)]);
});

test("人物が500人いても、全員を登録の新しい順に返す", async () => {
	const { testDb, put, list } = await setup();
	await using _ = testDb;
	const ids = Array.from(
		{ length: 500 },
		(_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
	);
	for (const [i, id] of ids.entries())
		expect((await put(id, body({ fullName: `人物${i}` }))).status).toBe(204);
	const people = await list();
	expect(people).toHaveLength(500);
	expect(people.map((p) => p.id)).toEqual([...ids].reverse());
});

const statusOf = async (
	testDb: {
		db: {
			query: {
				people: {
					findMany: () => Promise<
						{ id: string; status: string; createdAt: Date; updatedAt: Date }[]
					>;
				};
			};
		};
	},
	id: string,
) => (await testDb.db.query.people.findMany()).find((row) => row.id === id);

test("削除すると一覧から消え、行は status が deleted のまま残る。created_at は変わらず、updated_at は進む", async () => {
	const { testDb, put, list } = await setup();
	await using _ = testDb;
	await put(A, body({ fullName: "残す" }));
	await put(B, body({ fullName: "消す" }));
	const before = await statusOf(testDb, B);
	await new Promise((resolve) => setTimeout(resolve, 10));

	expect(
		(await put(B, body({ fullName: "消す", status: "deleted" }))).status,
	).toBe(204);
	expect(await list()).toEqual([shown(A, body({ fullName: "残す" }))]);
	const after = await statusOf(testDb, B);
	expect(after?.status).toBe("deleted");
	expect(after?.createdAt).toEqual(before?.createdAt);
	expect(after?.updatedAt.getTime()).toBeGreaterThan(
		before?.updatedAt.getTime() ?? 0,
	);
});

test("同じ削除を2回送っても、どちらも204で、一覧には出ない", async () => {
	const { testDb, put, list } = await setup();
	await using _ = testDb;
	await put(A, body());
	const deleted = body({ status: "deleted" });
	expect((await put(A, deleted)).status).toBe(204);
	expect((await put(A, deleted)).status).toBe(204);
	expect(await list()).toEqual([]);
	expect((await testDb.db.query.people.findMany()).length).toBe(1);
});

test("登録されていないidに削除を送っても204で、deleted の行が増え、一覧には出ない", async () => {
	const { testDb, put, list } = await setup();
	await using _ = testDb;
	expect((await put(A, body({ status: "deleted" }))).status).toBe(204);
	expect(await list()).toEqual([]);
	expect((await statusOf(testDb, A))?.status).toBe("deleted");
});

test("削除済みのidに active を送ると、一覧に戻る", async () => {
	const { testDb, put, list } = await setup();
	await using _ = testDb;
	await put(A, body({ status: "deleted" }));
	await put(A, body({ fullName: "戻った" }));
	expect(await list()).toEqual([shown(A, body({ fullName: "戻った" }))]);
});

test("編集しても、一覧での位置は変わらない", async () => {
	const { testDb, put, list } = await setup();
	await using _ = testDb;
	await put(A, body({ fullName: "一人目" }));
	await put(B, body({ fullName: "二人目" }));
	await put(A, body({ fullName: "直した" }));
	expect((await list()).map((p) => p.fullName)).toEqual(["二人目", "直した"]);
});

test.each([
	["status がない", undefined],
	["status が空の文字", ""],
	["status が知らない値", "archived"],
	["status が大文字", "ACTIVE"],
	["status が数", 1],
	["status が null", null],
])("%s本文は400を返し、何も書かない", async (_name, status) => {
	const { testDb, put, list } = await setup();
	await using _ = testDb;
	const value = { ...body(), status };
	if (status === undefined) delete (value as { status?: unknown }).status;
	const response = await put(A, value);
	expect(response.status).toBe(400);
	expect((await errorOf(response)).fields[0]?.path).toEqual(["status"]);
	expect((await testDb.db.query.people.findMany()).length).toBe(0);
	expect(await list()).toEqual([]);
});

test("削除のときも、ほかの項目は同じ決まりで確かめる", async () => {
	const { testDb, put } = await setup();
	await using _ = testDb;
	const response = await put(A, body({ status: "deleted", fullName: " " }));
	expect(response.status).toBe(400);
});

test("status を指定せずに入った行は、有効として一覧に出る", async () => {
	const { testDb, list } = await setup();
	await using _ = testDb;
	await testDb.db.execute(
		sql`insert into people (id, full_name, sex, life_status) values (${A}, '既存 太郎', 'male', 'living')`,
	);
	expect((await statusOf(testDb, A))?.status).toBe("active");
	expect(await list()).toEqual([shown(A, body({ fullName: "既存 太郎" }))]);
});
