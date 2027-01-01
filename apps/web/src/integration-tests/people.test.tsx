import {
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import { PeoplePage } from "../features/people/people-page.tsx";
import type { Person } from "../features/people/types.ts";

type Call = { method: string; path: string; body: unknown };
type Handler = (call: Call) => Response | Promise<Response>;

/** fetch を差し替え、画面が送った内容を記録する */
function stubApi(handler: Handler) {
	const calls: Call[] = [];
	vi.stubGlobal("fetch", async (input: unknown, init?: RequestInit) => {
		const request = input instanceof Request ? input : undefined;
		const body = init?.body ?? (await request?.text());
		const call = {
			method: init?.method ?? request?.method ?? "GET",
			path: new URL(String(request?.url ?? input), "http://localhost").pathname,
			body: typeof body === "string" && body ? JSON.parse(body) : undefined,
		};
		calls.push(call);
		return handler(call);
	});
	return calls;
}

const date = (year: number, month: number | null, day: number | null) => ({
	year,
	month,
	day,
});
const person = (change: Partial<Person> = {}): Person => ({
	id: "11111111-1111-4111-8111-111111111111",
	fullName: "見本 太郎",
	sex: "male",
	lifeStatus: "living",
	birthDate: null,
	deathDate: null,
	...change,
});

/** 登録した人物を先頭に足す、APIの代わり */
function fakeServer(
	initial: Person[] = [],
	put?: (call: Call) => Response | undefined | Promise<Response | undefined>,
) {
	const people = [...initial];
	const calls = stubApi(async (call) => {
		if (call.method === "PUT") {
			const failure = await put?.(call);
			if (failure) return failure;
			const id = call.path.split("/").at(-1) as string;
			const { status, ...body } = (call.body ?? {}) as Omit<Person, "id"> & {
				status: string;
			};
			// 実際のAPIと同じく、氏名の前後の空白は取り除いて保存し、削除した人物は一覧から除く。`status` は返さない
			const rest = { ...body, fullName: body.fullName.trim() };
			const index = people.findIndex((p) => p.id === id);
			if (status === "deleted") {
				if (index >= 0) people.splice(index, 1);
			} else if (index >= 0) people[index] = { id, ...rest };
			else people.unshift({ id, ...rest });
			return new Response(null, { status: 204 });
		}
		return Response.json(people);
	});
	return { calls, people };
}
const puts = (calls: Call[]) => calls.filter((call) => call.method === "PUT");
const failure =
	(status = 500) =>
	() =>
		Response.json({ code: "internal_error" }, { status });

async function openDialog() {
	// 読み込み中のボタンは、読み込みが終わると入れ替わるので、終わるのを待つ
	await waitFor(() =>
		expect(screen.queryByText("読み込んでいます")).toBeNull(),
	);
	await userEvent.click(
		await screen.findByRole("button", { name: /人物追加/ }),
	);
	return screen.getByRole("dialog", { name: "人物追加" });
}
const field = (dialog: HTMLElement, name: string) =>
	within(dialog).getByRole("textbox", { name }) as HTMLInputElement;
const submit = (dialog: HTMLElement) =>
	userEvent.click(within(dialog).getByRole("button", { name: "登録" }));

async function fill(
	dialog: HTMLElement,
	values: {
		name?: string;
		birth?: [string, string, string];
		death?: [string, string, string];
	},
) {
	if (values.name !== undefined)
		await userEvent.type(field(dialog, "氏名"), values.name);
	for (const [label, parts] of [
		["生年月日", values.birth],
		["没年月日", values.death],
	] as const)
		if (parts)
			for (const [index, unit] of ["年", "月", "日"].entries())
				if (parts[index])
					await userEvent.type(
						field(dialog, `${label}の${unit}`),
						parts[index],
					);
}

test("読み込んでいる間は、「読み込んでいます」を出す", async () => {
	stubApi(() => new Promise(() => {}));
	render(<PeoplePage />);
	expect(await screen.findByText("読み込んでいます")).toBeTruthy();
	expect(screen.queryByText("まだ誰もいません")).toBeNull();
});

test("0件のときは、0件の表示を出す。人物追加のボタンは1つだけ", async () => {
	fakeServer([]);
	render(<PeoplePage />);
	expect(await screen.findByText("まだ誰もいません")).toBeTruthy();
	expect(screen.getByText("最初の1人を追加しましょう。")).toBeTruthy();
	expect(screen.getAllByRole("button", { name: /人物追加/ })).toHaveLength(1);
	expect(screen.queryByRole("table")).toBeNull();
	expect(screen.queryByText(/人$/)).toBeNull();
});

test("0件の表示からも、人物を追加できる", async () => {
	fakeServer([]);
	render(<PeoplePage />);
	await screen.findByText("まだ誰もいません");
	await userEvent.click(screen.getByRole("button", { name: /人物追加/ }));
	expect(screen.getByRole("dialog", { name: "人物追加" })).toBeTruthy();
});

test("読み込みに失敗したら、失敗の表示を出し、0件の表示は出さない。押すと読み直す", async () => {
	let failing = true;
	const calls = stubApi(() =>
		failing
			? Response.json({ code: "internal_error" }, { status: 500 })
			: Response.json([person()]),
	);
	render(<PeoplePage />);
	expect(await screen.findByText("読み込めませんでした")).toBeTruthy();
	expect(screen.queryByText("まだ誰もいません")).toBeNull();

	failing = false;
	await userEvent.click(
		screen.getByRole("button", { name: "もう一度読み込む" }),
	);
	expect(await screen.findByText("見本 太郎")).toBeTruthy();
	expect(calls).toHaveLength(2);
});

test("通信が失敗したときも、失敗の表示を出す", async () => {
	vi.stubGlobal("fetch", async () => {
		throw new TypeError("fetch failed");
	});
	render(<PeoplePage />);
	expect(await screen.findByText("読み込めませんでした")).toBeTruthy();
});

test("一覧は、氏名、性別、存命状況、生没年月日の順に、人数とともに出す", async () => {
	fakeServer([
		person({
			fullName: "見本 太郎",
			lifeStatus: "deceased",
			birthDate: date(1901, null, null),
			deathDate: date(1978, 4, null),
		}),
		person({
			id: "22222222-2222-4222-8222-222222222222",
			fullName: "見本 花子",
			sex: "female",
			lifeStatus: "deceased",
			birthDate: date(1908, 11, 3),
		}),
		person({
			id: "33333333-3333-4333-8333-333333333333",
			fullName: "架空 一郎",
			birthDate: date(1955, 7, 21),
		}),
		person({
			id: "44444444-4444-4444-8444-444444444444",
			fullName: "ミホン",
			sex: "unknown",
			lifeStatus: "unknown",
		}),
	]);
	render(<PeoplePage />);
	await screen.findByText("見本 太郎");
	expect(screen.getByText("4人")).toBeTruthy();
	expect(
		screen.getAllByRole("columnheader").map((header) => header.textContent),
	).toEqual(["氏名", "性別", "存命状況", "生没年月日", "操作"]);
	const rows = screen.getAllByRole("row").slice(1);
	expect(rows.map((row) => row.textContent)).toEqual([
		"見本 太郎男性故人1901年 〜 1978年4月詳細削除",
		"見本 花子女性故人1908年11月3日 〜 不明詳細削除",
		"架空 一郎男性存命1955年7月21日 〜詳細削除",
		"ミホン不明不明—詳細削除",
	]);
});

test("モーダルは、最初は男性、存命で、没年月日を入力できない", async () => {
	fakeServer([person()]);
	render(<PeoplePage />);
	const dialog = await openDialog();
	expect(
		(within(dialog).getByRole("radio", { name: "男性" }) as HTMLInputElement)
			.checked,
	).toBe(true);
	expect(
		(within(dialog).getByRole("radio", { name: "存命" }) as HTMLInputElement)
			.checked,
	).toBe(true);
	expect(field(dialog, "氏名").value).toBe("");
	expect(field(dialog, "没年月日の年").disabled).toBe(true);
	expect(field(dialog, "生年月日の年").disabled).toBe(false);
	expect(within(dialog).getByRole("button", { name: "やめる" })).toBeTruthy();
	expect(within(dialog).getByRole("button", { name: "閉じる" })).toBeTruthy();
});

test("登録すると、モーダルが閉じて、一覧の一番上に出る", async () => {
	const { calls } = fakeServer([person({ fullName: "既存 一郎" })]);
	render(<PeoplePage />);
	const dialog = await openDialog();
	await fill(dialog, { name: "  新規 次郎 " });
	await submit(dialog);

	await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
	await waitFor(() => {
		const rows = screen.getAllByRole("row").slice(1);
		expect(rows.map((row) => row.textContent?.slice(0, 5))).toEqual([
			"新規 次郎",
			"既存 一郎",
		]);
	});
	const [call] = puts(calls);
	expect(call?.path).toMatch(/^\/api\/people\/[0-9a-f-]{36}$/);
	expect(call?.body).toEqual({
		status: "active",
		fullName: "  新規 次郎 ",
		sex: "male",
		lifeStatus: "living",
		birthDate: null,
		deathDate: null,
	});
});

test("日付は、年だけ、年と月だけでも送れ、「04」は4にする", async () => {
	const { calls } = fakeServer([person()]);
	render(<PeoplePage />);
	const dialog = await openDialog();
	await userEvent.click(within(dialog).getByRole("radio", { name: "故人" }));
	await fill(dialog, {
		name: "見本",
		birth: ["1901", "", ""],
		death: ["1978", "04", ""],
	});
	await submit(dialog);
	await waitFor(() => expect(puts(calls)).toHaveLength(1));
	expect(puts(calls)[0]?.body).toMatchObject({
		lifeStatus: "deceased",
		birthDate: { year: 1901, month: null, day: null },
		deathDate: { year: 1978, month: 4, day: null },
	});
});

test.each([
	["空", "", "入力してください"],
	["空白だけ", "   ", "入力してください"],
	["101文字", "あ".repeat(101), "100文字以内で入力してください"],
])("氏名が%sのときは、欄の下に文を出し、送らない", async (_, name, message) => {
	const { calls } = fakeServer([person()]);
	render(<PeoplePage />);
	const dialog = await openDialog();
	if (name.trim()) await userEvent.click(field(dialog, "氏名"));
	if (name)
		fireEvent.change(field(dialog, "氏名"), { target: { value: name } });
	await submit(dialog);
	expect(within(dialog).getByText(message)).toBeTruthy();
	expect(field(dialog, "氏名").getAttribute("aria-invalid")).toBe("true");
	expect(puts(calls)).toHaveLength(0);
	expect(screen.getByRole("dialog")).toBeTruthy();
});

test("氏名が100文字なら送る", async () => {
	const { calls } = fakeServer([person()]);
	render(<PeoplePage />);
	const dialog = await openDialog();
	fireEvent.change(field(dialog, "氏名"), {
		target: { value: "あ".repeat(100) },
	});
	await submit(dialog);
	await waitFor(() => expect(puts(calls)).toHaveLength(1));
});

test("同じ氏名の人物も登録できる", async () => {
	const { calls } = fakeServer([person({ fullName: "見本 太郎" })]);
	render(<PeoplePage />);
	const dialog = await openDialog();
	await fill(dialog, { name: "見本 太郎" });
	await submit(dialog);
	await waitFor(() => expect(screen.getAllByText("見本 太郎")).toHaveLength(2));
	expect(puts(calls)).toHaveLength(1);
});

test.each([
	["年がない", ["", "4", ""], "年を入力してください"],
	["日だけがあって月がない", ["1901", "", "3"], "月を入力してください"],
	["2月30日", ["1901", "2", "30"], "正しい日付を入力してください"],
	[
		"うるう年でない2月29日",
		["2023", "2", "29"],
		"正しい日付を入力してください",
	],
	["年が0", ["0", "", ""], "正しい日付を入力してください"],
	["13月", ["1901", "13", ""], "正しい日付を入力してください"],
] as [string, [string, string, string], string][])(
	"生年月日が%sのときは、欄の下に文を出し、直すまで送らない",
	async (_, birth, message) => {
		const { calls } = fakeServer([person()]);
		render(<PeoplePage />);
		const dialog = await openDialog();
		await fill(dialog, { name: "見本", birth });
		await submit(dialog);
		expect(within(dialog).getByText(message)).toBeTruthy();
		expect(field(dialog, "生年月日の年").getAttribute("aria-invalid")).toBe(
			"true",
		);
		expect(puts(calls)).toHaveLength(0);
	},
);

test("日付の誤りを直すと、送れる", async () => {
	const { calls } = fakeServer([person()]);
	render(<PeoplePage />);
	const dialog = await openDialog();
	await fill(dialog, { name: "見本", birth: ["1901", "2", "30"] });
	await submit(dialog);
	expect(puts(calls)).toHaveLength(0);

	await userEvent.clear(field(dialog, "生年月日の日"));
	await userEvent.type(field(dialog, "生年月日の日"), "28");
	await submit(dialog);
	await waitFor(() => expect(puts(calls)).toHaveLength(1));
});

test("氏名と日付の誤りは、一緒に出る。1つの日付の誤りは、1つだけ出る", async () => {
	fakeServer([person()]);
	render(<PeoplePage />);
	const dialog = await openDialog();
	await fill(dialog, { birth: ["0", "", "31"] });
	await submit(dialog);
	expect(within(dialog).getByText("入力してください")).toBeTruthy();
	expect(within(dialog).getByText("月を入力してください")).toBeTruthy();
	expect(within(dialog).queryByText("正しい日付を入力してください")).toBeNull();
});

test("没年月日が生年月日より前のときは、没年月日の下に文を出す。同じ日は送れる", async () => {
	const { calls } = fakeServer([person()]);
	render(<PeoplePage />);
	const dialog = await openDialog();
	await userEvent.click(within(dialog).getByRole("radio", { name: "故人" }));
	await fill(dialog, {
		name: "見本",
		birth: ["1950", "5", "2"],
		death: ["1950", "5", "1"],
	});
	await submit(dialog);
	expect(
		within(dialog).getByText("生年月日以後の日付を入力してください"),
	).toBeTruthy();
	expect(field(dialog, "没年月日の年").getAttribute("aria-invalid")).toBe(
		"true",
	);
	expect(field(dialog, "生年月日の年").getAttribute("aria-invalid")).toBe(
		"false",
	);
	expect(puts(calls)).toHaveLength(0);

	await userEvent.clear(field(dialog, "没年月日の日"));
	await userEvent.type(field(dialog, "没年月日の日"), "2");
	await submit(dialog);
	await waitFor(() => expect(puts(calls)).toHaveLength(1));
});

test("APIが返す日付の誤りは、日付の欄の下に出し、モーダルは開いたまま", async () => {
	const { calls } = fakeServer([person()], () =>
		Response.json(
			{
				code: "invalid_input",
				fields: [
					{
						path: ["birthDate"],
						code: "invalid_format",
						format: "future_date",
					},
				],
			},
			{ status: 400 },
		),
	);
	render(<PeoplePage />);
	const dialog = await openDialog();
	await fill(dialog, { name: "見本", birth: ["1901", "", ""] });
	await submit(dialog);
	expect(
		await within(dialog).findByText("今日までの日付を入力してください"),
	).toBeTruthy();
	expect(
		within(dialog).queryByText("登録できませんでした。もう一度お試しください"),
	).toBeNull();
	expect(field(dialog, "氏名").value).toBe("見本");
	expect(field(dialog, "生年月日の年").value).toBe("1901");
	expect(puts(calls)).toHaveLength(1);
});

test("没年月日は、故人のときだけ入力でき、値は残るが、故人以外では送らない", async () => {
	const { calls } = fakeServer([person()]);
	render(<PeoplePage />);
	const dialog = await openDialog();
	await userEvent.click(within(dialog).getByRole("radio", { name: "故人" }));
	expect(field(dialog, "没年月日の年").disabled).toBe(false);
	await fill(dialog, { name: "見本", death: ["1978", "4", ""] });

	const life = within(dialog).getByRole("group", { name: "存命状況" });
	for (const status of ["存命", "不明"]) {
		await userEvent.click(within(life).getByRole("radio", { name: status }));
		expect(field(dialog, "没年月日の年").disabled).toBe(true);
		expect(field(dialog, "没年月日の年").value).toBe("1978");
	}
	await submit(dialog);
	await waitFor(() => expect(puts(calls)).toHaveLength(1));
	expect(puts(calls)[0]?.body).toMatchObject({
		lifeStatus: "unknown",
		deathDate: null,
	});
});

test("故人に戻すと、残した没年月日をそのまま使える", async () => {
	const { calls } = fakeServer([person()]);
	render(<PeoplePage />);
	const dialog = await openDialog();
	const life = within(dialog).getByRole("group", { name: "存命状況" });
	await userEvent.click(within(life).getByRole("radio", { name: "故人" }));
	await fill(dialog, { name: "見本", death: ["1978", "4", ""] });
	await userEvent.click(within(life).getByRole("radio", { name: "存命" }));
	await userEvent.click(within(life).getByRole("radio", { name: "故人" }));
	await submit(dialog);
	await waitFor(() => expect(puts(calls)).toHaveLength(1));
	expect(puts(calls)[0]?.body).toMatchObject({
		deathDate: { year: 1978, month: 4, day: null },
	});
});

test("故人以外のときは、没年月日に誤りがあっても送れる", async () => {
	const { calls } = fakeServer([person()]);
	render(<PeoplePage />);
	const dialog = await openDialog();
	const life = within(dialog).getByRole("group", { name: "存命状況" });
	await userEvent.click(within(life).getByRole("radio", { name: "故人" }));
	await fill(dialog, { name: "見本", death: ["1901", "2", "30"] });
	await userEvent.click(within(life).getByRole("radio", { name: "存命" }));
	await submit(dialog);
	await waitFor(() => expect(puts(calls)).toHaveLength(1));
	expect(puts(calls)[0]?.body).toMatchObject({ deathDate: null });
});

test("日付の欄は、全角の数字を半角に直し、数字でない文字を取り除き、桁数で切る", async () => {
	fakeServer([person()]);
	render(<PeoplePage />);
	const dialog = await openDialog();
	const year = field(dialog, "生年月日の年");
	const month = field(dialog, "生年月日の月");
	fireEvent.change(year, { target: { value: "１９０１ab" } });
	expect(year.value).toBe("1901");
	fireEvent.change(year, { target: { value: "190123" } });
	expect(year.value).toBe("1901");
	fireEvent.change(month, { target: { value: "０４５" } });
	expect(month.value).toBe("04");
});

test("日本語入力の変換中は直さず、確定してから直す", async () => {
	fakeServer([person()]);
	render(<PeoplePage />);
	const dialog = await openDialog();
	const year = field(dialog, "生年月日の年");
	fireEvent.compositionStart(year);
	fireEvent.change(year, { target: { value: "いち" } });
	expect(year.value).toBe("いち");
	fireEvent.change(year, { target: { value: "１９０１" } });
	expect(year.value).toBe("１９０１");
	fireEvent.compositionEnd(year);
	expect(year.value).toBe("1901");
});

test.each([
	["APIの失敗（500）", failure(500)],
	[
		"入力欄に結び付かない誤り（400）",
		() => Response.json({ code: "invalid_input" }, { status: 400 }),
	],
	[
		"出す入力欄がない誤り（400）",
		() =>
			Response.json(
				{
					code: "invalid_input",
					fields: [{ path: ["sex"], code: "invalid_value" }],
				},
				{ status: 400 },
			),
	],
])(
	"登録に失敗したとき（%s）は、共通の文を出し、入力した内容を残す",
	async (_, put) => {
		fakeServer([person()], put);
		render(<PeoplePage />);
		const dialog = await openDialog();
		await userEvent.click(within(dialog).getByRole("radio", { name: "女性" }));
		await userEvent.click(within(dialog).getByRole("radio", { name: "故人" }));
		await fill(dialog, {
			name: "見本",
			birth: ["1901", "", ""],
			death: ["1978", "", ""],
		});
		await submit(dialog);

		expect(await within(dialog).findByRole("alert")).toHaveProperty(
			"textContent",
			"登録できませんでした。もう一度お試しください",
		);
		expect(field(dialog, "氏名").value).toBe("見本");
		expect(field(dialog, "生年月日の年").value).toBe("1901");
		expect(field(dialog, "没年月日の年").value).toBe("1978");
		expect(
			(within(dialog).getByRole("radio", { name: "女性" }) as HTMLInputElement)
				.checked,
		).toBe(true);
		expect(
			(within(dialog).getByRole("radio", { name: "故人" }) as HTMLInputElement)
				.checked,
		).toBe(true);
		expect(screen.getByRole("dialog")).toBeTruthy();
		expect(
			(
				within(dialog).getByRole("button", {
					name: "登録",
				}) as HTMLButtonElement
			).disabled,
		).toBe(false);
	},
);

test("通信が失敗したときも、共通の文を出す。押し直しても、同じidで送る", async () => {
	let first = true;
	const { calls } = fakeServer([person()], () => {
		if (!first) return undefined;
		first = false;
		throw new TypeError("fetch failed");
	});
	render(<PeoplePage />);
	const dialog = await openDialog();
	await fill(dialog, { name: "見本" });
	await submit(dialog);
	expect(await within(dialog).findByRole("alert")).toBeTruthy();

	await submit(dialog);
	await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
	const [a, b] = puts(calls);
	expect(a?.path).toBe(b?.path);
	expect(puts(calls)).toHaveLength(2);
});

test("送ったあとの失敗の文は、次に成功したときに消える", async () => {
	let first = true;
	fakeServer([person()], () => {
		if (!first) return undefined;
		first = false;
		return failure()();
	});
	render(<PeoplePage />);
	let dialog = await openDialog();
	await fill(dialog, { name: "見本" });
	await submit(dialog);
	await within(dialog).findByRole("alert");
	await submit(dialog);
	await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
	dialog = await openDialog();
	expect(within(dialog).queryByRole("alert")).toBeNull();
});

test("送信中は、登録も、やめるも、×も押せず、Escキーでも閉じない", async () => {
	let finish: (response: Response) => void = () => {};
	const calls = stubApi((call) =>
		call.method === "PUT"
			? new Promise<Response>((resolve) => {
					finish = resolve;
				})
			: Response.json([]),
	);
	render(<PeoplePage />);
	const dialog = await openDialog();
	await fill(dialog, { name: "見本" });
	await submit(dialog);

	const button = (name: string) =>
		within(dialog).getByRole("button", { name }) as HTMLButtonElement;
	await waitFor(() => expect(button("登録").disabled).toBe(true));
	expect(button("やめる").disabled).toBe(true);
	expect(button("閉じる").disabled).toBe(true);

	const cancel = new Event("cancel", { cancelable: true });
	dialog.dispatchEvent(cancel);
	expect(cancel.defaultPrevented).toBe(true);
	expect(screen.getByRole("dialog")).toBeTruthy();

	fireEvent.submit(dialog.querySelector("form") as HTMLFormElement);
	expect(puts(calls)).toHaveLength(1);

	finish(new Response(null, { status: 204 }));
	await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

test.each(["やめる", "閉じる"])(
	"「%s」を押すと、確認なしで閉じ、入力した内容は捨てる",
	async (name) => {
		const { calls } = fakeServer([person()]);
		render(<PeoplePage />);
		let dialog = await openDialog();
		await fill(dialog, { name: "途中", birth: ["1901", "", ""] });
		await userEvent.click(within(dialog).getByRole("button", { name }));
		expect(screen.queryByRole("dialog")).toBeNull();
		expect(puts(calls)).toHaveLength(0);

		dialog = await openDialog();
		expect(field(dialog, "氏名").value).toBe("");
		expect(field(dialog, "生年月日の年").value).toBe("");
	},
);

test("送信中でないときにEscキーを押すと、「やめる」と同じ動きにする", async () => {
	fakeServer([person()]);
	render(<PeoplePage />);
	const dialog = await openDialog();
	await fill(dialog, { name: "途中" });
	dialog.dispatchEvent(new Event("cancel", { cancelable: true }));
	await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

test("開くたびに、新しいidで送る", async () => {
	const { calls } = fakeServer([person()]);
	render(<PeoplePage />);
	for (const name of ["一人目", "二人目"]) {
		const dialog = await openDialog();
		await fill(dialog, { name });
		await submit(dialog);
		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
	}
	const [a, b] = puts(calls);
	expect(a?.path).not.toBe(b?.path);
});

test("登録は成功したが、読み直しに失敗したら、読み込みの失敗の表示を出す", async () => {
	let registered = false;
	stubApi((call) => {
		if (call.method === "PUT") {
			registered = true;
			return new Response(null, { status: 204 });
		}
		return registered ? failure()() : Response.json([person()]);
	});
	render(<PeoplePage />);
	const dialog = await openDialog();
	await fill(dialog, { name: "見本" });
	await submit(dialog);
	expect(await screen.findByText("読み込めませんでした")).toBeTruthy();
	expect(screen.queryByRole("dialog")).toBeNull();
});

test("前後に空白を付けた100文字の氏名は、空白を除いて数えるので送れる", async () => {
	const { calls } = fakeServer([person()]);
	render(<PeoplePage />);
	const dialog = await openDialog();
	fireEvent.change(field(dialog, "氏名"), {
		target: { value: ` 　${"あ".repeat(100)}　 ` },
	});
	await submit(dialog);
	await waitFor(() => expect(puts(calls)).toHaveLength(1));
	expect(
		within(dialog).queryByText("100文字以内で入力してください"),
	).toBeNull();
});

test("没年月日の誤りは、没年月日の下に出る。生年月日の欄には出ない", async () => {
	const { calls } = fakeServer([person()]);
	render(<PeoplePage />);
	const dialog = await openDialog();
	await userEvent.click(within(dialog).getByRole("radio", { name: "故人" }));
	await fill(dialog, { name: "見本", death: ["1901", "2", "30"] });
	await submit(dialog);
	expect(within(dialog).getByText("正しい日付を入力してください")).toBeTruthy();
	expect(field(dialog, "没年月日の年").getAttribute("aria-invalid")).toBe(
		"true",
	);
	expect(field(dialog, "生年月日の年").getAttribute("aria-invalid")).toBe(
		"false",
	);
	expect(puts(calls)).toHaveLength(0);
});

test("500人いても、ページを分けずに全員を登録の新しい順に出す", async () => {
	const people = Array.from({ length: 500 }, (_, i) =>
		person({
			id: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
			fullName: `人物${i}`,
		}),
	);
	fakeServer(people);
	render(<PeoplePage />);
	await screen.findByText("人物0");
	expect(screen.getByText("500人")).toBeTruthy();
	const rows = screen.getAllByRole("row").slice(1);
	expect(rows).toHaveLength(500);
	expect(rows[0]?.textContent).toContain("人物0");
	expect(rows[499]?.textContent).toContain("人物499");
});

test("登録が成功したあとに開き直すと、入力は空から始まり、最初の選択に戻っている", async () => {
	fakeServer([person()]);
	render(<PeoplePage />);
	let dialog = await openDialog();
	await userEvent.click(within(dialog).getByRole("radio", { name: "女性" }));
	await userEvent.click(within(dialog).getByRole("radio", { name: "故人" }));
	await fill(dialog, { name: "見本", birth: ["1901", "", ""] });
	await submit(dialog);
	await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

	dialog = await openDialog();
	expect(field(dialog, "氏名").value).toBe("");
	expect(field(dialog, "生年月日の年").value).toBe("");
	expect(
		(within(dialog).getByRole("radio", { name: "男性" }) as HTMLInputElement)
			.checked,
	).toBe(true);
	expect(
		(within(dialog).getByRole("radio", { name: "存命" }) as HTMLInputElement)
			.checked,
	).toBe(true);
	expect(field(dialog, "没年月日の年").disabled).toBe(true);
});

const FUTURE = "今日までの日付を入力してください";
const describedText = (input: HTMLElement) =>
	(input.getAttribute("aria-describedby") ?? "")
		.split(" ")
		.map((id) => document.getElementById(id)?.textContent)
		.join("");

test("モーダルを開いた直後は、氏名の欄にフォーカスがある", async () => {
	fakeServer([person()]);
	render(<PeoplePage />);
	const dialog = await openDialog();
	expect(document.activeElement).toBe(field(dialog, "氏名"));
	// 閉じて開き直しても、氏名の欄にフォーカスがある
	await userEvent.click(within(dialog).getByRole("button", { name: "やめる" }));
	const reopened = await openDialog();
	expect(document.activeElement).toBe(field(reopened, "氏名"));
});

test("日付の誤りの文は、年・月・日の欄に aria-describedby で結び付く", async () => {
	fakeServer([person()]);
	render(<PeoplePage />);
	const dialog = await openDialog();
	await userEvent.click(within(dialog).getByRole("radio", { name: "故人" }));
	await fill(dialog, {
		name: "見本",
		birth: ["1901", "2", "30"],
		death: ["1978", "2", "30"],
	});
	await submit(dialog);
	for (const label of ["生年月日", "没年月日"])
		for (const unit of ["年", "月", "日"])
			expect(describedText(field(dialog, `${label}の${unit}`))).toBe(
				"正しい日付を入力してください",
			);
	// 生年月日の欄は、没年月日の文を指さない
	expect(
		field(dialog, "生年月日の年").getAttribute("aria-describedby"),
	).not.toBe(field(dialog, "没年月日の年").getAttribute("aria-describedby"));
	// 直して文が消えたら、読み上げる説明も空になる。誤りのない没年月日の欄も空
	await userEvent.clear(field(dialog, "生年月日の日"));
	await userEvent.type(field(dialog, "生年月日の日"), "28");
	for (const unit of ["年", "月", "日"])
		expect(describedText(field(dialog, `生年月日の${unit}`))).toBe("");
	for (const unit of ["年", "月", "日"])
		expect(describedText(field(dialog, `没年月日の${unit}`))).toBe(
			"正しい日付を入力してください",
		);
});

test("一覧の「〜」は、薄い灰色（text-sub）で、前後は半角の空白のまま", async () => {
	fakeServer([
		person({
			birthDate: date(1901, null, null),
			deathDate: date(1978, 4, null),
		}),
	]);
	render(<PeoplePage />);
	const tilde = await screen.findByText("〜");
	expect(tilde.className).toContain("text-sub");
	expect(tilde.parentElement?.textContent).toBe("1901年 〜 1978年4月");
});

test("片方だけの日付と存命の人物でも、「〜」は「不明」と同じ薄い灰色", async () => {
	fakeServer([
		person({ lifeStatus: "deceased", birthDate: date(1908, 11, 3) }),
		person({
			id: "22222222-2222-4222-8222-222222222222",
			lifeStatus: "deceased",
			deathDate: date(1978, 4, null),
		}),
		person({
			id: "33333333-3333-4333-8333-333333333333",
			birthDate: date(1955, 7, 21),
		}),
	]);
	render(<PeoplePage />);
	const tildes = await screen.findAllByText("〜");
	expect(tildes).toHaveLength(3);
	for (const tilde of tildes) expect(tilde.className).toContain("text-sub");
	expect(tildes.map((tilde) => tilde.parentElement?.textContent)).toEqual([
		"1908年11月3日 〜 不明",
		"不明 〜 1978年4月",
		"1955年7月21日 〜",
	]);
	for (const unknown of screen.getAllByText("不明", {
		selector: "span.text-sub",
	}))
		expect(unknown.className).toContain("text-sub");
});

const outside = (dialog: HTMLElement) => {
	vi.spyOn(dialog, "getBoundingClientRect").mockReturnValue({
		left: 100,
		right: 600,
		top: 100,
		bottom: 500,
	} as DOMRect);
};

test("モーダルの外側を押すと、確認なしで閉じ、入力は捨てる", async () => {
	const { calls } = fakeServer([person()]);
	render(<PeoplePage />);
	let dialog = await openDialog();
	outside(dialog);
	await fill(dialog, { name: "途中" });
	fireEvent.pointerDown(dialog, { clientX: 10, clientY: 10 });
	fireEvent.click(dialog, { clientX: 10, clientY: 10 });
	expect(screen.queryByRole("dialog")).toBeNull();
	expect(puts(calls)).toHaveLength(0);

	dialog = await openDialog();
	expect(field(dialog, "氏名").value).toBe("");
});

test("モーダルの内側を押しても閉じない。入力欄から外側へドラッグして離しても閉じない", async () => {
	fakeServer([person()]);
	render(<PeoplePage />);
	const dialog = await openDialog();
	outside(dialog);
	// 内側で押して、外側で離す
	fireEvent.pointerDown(field(dialog, "氏名"), { clientX: 200, clientY: 200 });
	fireEvent.click(dialog, { clientX: 10, clientY: 10 });
	expect(screen.getByRole("dialog")).toBeTruthy();
	// 内側を押す
	fireEvent.pointerDown(dialog, { clientX: 200, clientY: 200 });
	fireEvent.click(dialog, { clientX: 200, clientY: 200 });
	expect(screen.getByRole("dialog")).toBeTruthy();
});

test("送信中は、外側を押しても閉じない", async () => {
	let finish: (response: Response) => void = () => {};
	stubApi((call) =>
		call.method === "PUT"
			? new Promise<Response>((resolve) => {
					finish = resolve;
				})
			: Response.json([]),
	);
	render(<PeoplePage />);
	const dialog = await openDialog();
	outside(dialog);
	await fill(dialog, { name: "見本" });
	await submit(dialog);
	await waitFor(() =>
		expect(
			(
				within(dialog).getByRole("button", {
					name: "登録",
				}) as HTMLButtonElement
			).disabled,
		).toBe(true),
	);
	fireEvent.pointerDown(dialog, { clientX: 10, clientY: 10 });
	fireEvent.click(dialog, { clientX: 10, clientY: 10 });
	expect(screen.getByRole("dialog")).toBeTruthy();
	finish(new Response(null, { status: 204 }));
	await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

test.each([
	["生年月日", false],
	["没年月日", true],
])("%sが未来の日付なら、送らずに文を出す", async (label, deceased) => {
	const { calls } = fakeServer([person()]);
	render(<PeoplePage />);
	const dialog = await openDialog();
	if (deceased)
		await userEvent.click(within(dialog).getByRole("radio", { name: "故人" }));
	await fill(dialog, {
		name: "見本",
		[deceased ? "death" : "birth"]: ["2999", "", ""],
	});
	await submit(dialog);
	expect(within(dialog).getByText(FUTURE)).toBeTruthy();
	expect(field(dialog, `${label}の年`).getAttribute("aria-invalid")).toBe(
		"true",
	);
	expect(puts(calls)).toHaveLength(0);
});

test("未来かどうかは、日本時間の今日と比べる", async () => {
	// UTCでは12月28日の15:30、日本時間では12月29日の0:30
	vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-28T15:30:00Z") });
	try {
		const { calls } = fakeServer([person()]);
		render(<PeoplePage />);
		const dialog = await openDialog();
		await fill(dialog, { name: "見本", birth: ["2026", "12", "30"] });
		await submit(dialog);
		expect(within(dialog).getByText(FUTURE)).toBeTruthy();
		expect(puts(calls)).toHaveLength(0);

		await userEvent.clear(field(dialog, "生年月日の日"));
		await userEvent.type(field(dialog, "生年月日の日"), "29");
		await submit(dialog);
		await waitFor(() => expect(puts(calls)).toHaveLength(1));
	} finally {
		vi.useRealTimers();
	}
});

test("登録のあとの読み直し中は、前の一覧を出したままにし、読み終わったら入れ替える", async () => {
	let registered = false;
	let release: () => void = () => {};
	stubApi((call) => {
		if (call.method === "PUT") {
			registered = true;
			return new Response(null, { status: 204 });
		}
		if (!registered) return Response.json([person({ fullName: "既存 一郎" })]);
		return new Promise<Response>((resolve) => {
			release = () =>
				resolve(
					Response.json([
						person({
							id: "22222222-2222-4222-8222-222222222222",
							fullName: "新規 次郎",
						}),
						person({ fullName: "既存 一郎" }),
					]),
				);
		});
	});
	render(<PeoplePage />);
	const dialog = await openDialog();
	await fill(dialog, { name: "新規 次郎" });
	await submit(dialog);
	await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
	expect(screen.getByText("既存 一郎")).toBeTruthy();
	expect(screen.queryByText("読み込んでいます")).toBeNull();
	release();
	expect(await screen.findByText("新規 次郎")).toBeTruthy();
	expect(screen.getByText("既存 一郎")).toBeTruthy();
});

test("氏名の誤りは、直すと消え、空に戻すとまた出る", async () => {
	fakeServer([person()]);
	render(<PeoplePage />);
	const dialog = await openDialog();
	await submit(dialog);
	expect(within(dialog).getByText("入力してください")).toBeTruthy();
	await userEvent.type(field(dialog, "氏名"), "見");
	expect(within(dialog).queryByText("入力してください")).toBeNull();
	expect(field(dialog, "氏名").getAttribute("aria-invalid")).toBe("false");
	await userEvent.clear(field(dialog, "氏名"));
	expect(within(dialog).getByText("入力してください")).toBeTruthy();
});

test("生年月日を直すと、没年月日の誤りも確かめ直す", async () => {
	fakeServer([person()]);
	render(<PeoplePage />);
	const dialog = await openDialog();
	await userEvent.click(within(dialog).getByRole("radio", { name: "故人" }));
	await fill(dialog, {
		name: "見本",
		birth: ["1950", "5", "2"],
		death: ["1950", "5", "1"],
	});
	await submit(dialog);
	const before = "生年月日以後の日付を入力してください";
	expect(within(dialog).getByText(before)).toBeTruthy();
	// 生年月日を1日早めると、没年月日の誤りが消える
	await userEvent.clear(field(dialog, "生年月日の日"));
	await userEvent.type(field(dialog, "生年月日の日"), "1");
	expect(within(dialog).queryByText(before)).toBeNull();
});

test("直前の「登録」で誤りがなかった項目の新しい誤りは、次に「登録」を押すまで出さない", async () => {
	fakeServer([person()]);
	render(<PeoplePage />);
	const dialog = await openDialog();
	await userEvent.click(within(dialog).getByRole("radio", { name: "故人" }));
	await fill(dialog, { birth: ["1901", "2", "30"] });
	await submit(dialog);
	expect(within(dialog).getByText("入力してください")).toBeTruthy();
	// 誤りのなかった没年月日に誤りを入れても、すぐには出さない
	await fill(dialog, { death: ["1978", "2", "30"] });
	expect(
		within(dialog).getAllByText("正しい日付を入力してください"),
	).toHaveLength(1);
	// 誤りがあった生年月日を直しても、没年月日の文は出ない
	await userEvent.clear(field(dialog, "生年月日の日"));
	await userEvent.type(field(dialog, "生年月日の日"), "28");
	expect(within(dialog).queryByText("正しい日付を入力してください")).toBeNull();
	await submit(dialog);
	expect(within(dialog).getByText("正しい日付を入力してください")).toBeTruthy();
});

test("直した日付がまた誤りになったら、文をもう一度出す。直している間、フォーカスは動かない", async () => {
	fakeServer([person()]);
	render(<PeoplePage />);
	const dialog = await openDialog();
	await fill(dialog, { name: "見本", birth: ["1901", "2", "30"] });
	await submit(dialog);
	await userEvent.clear(field(dialog, "生年月日の日"));
	await userEvent.type(field(dialog, "生年月日の日"), "28");
	expect(within(dialog).queryByText("正しい日付を入力してください")).toBeNull();
	await userEvent.type(field(dialog, "氏名"), "x");
	expect(document.activeElement).toBe(field(dialog, "氏名"));
	await userEvent.clear(field(dialog, "生年月日の日"));
	await userEvent.type(field(dialog, "生年月日の日"), "29");
	expect(within(dialog).getByText("正しい日付を入力してください")).toBeTruthy();
	expect(document.activeElement).toBe(field(dialog, "生年月日の日"));
});

test("誤りの文が消えても、次に「登録」を押すまで場所を空けておく", async () => {
	fakeServer([person()]);
	render(<PeoplePage />);
	const dialog = await openDialog();
	await fill(dialog, { name: "見本", birth: ["1901", "2", "30"] });
	await submit(dialog);
	const note = document.getElementById(
		field(dialog, "生年月日の年").getAttribute("aria-describedby") ?? "",
	) as HTMLElement;
	await userEvent.clear(field(dialog, "生年月日の日"));
	await userEvent.type(field(dialog, "生年月日の日"), "28");
	expect(note.textContent).toBe("");
	expect(note.isConnected).toBe(true);
	expect(note.className).not.toContain("empty:hidden");
	expect(note.className).toContain("min-h-[1lh]");
	// 誤りのなかった没年月日の文は、場所を空けない
	const deathNote = document.getElementById(
		field(dialog, "没年月日の年").getAttribute("aria-describedby") ?? "",
	) as HTMLElement;
	expect(deathNote.className).toContain("empty:hidden");

	await submit(dialog);
	await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

test.each([
	["今日", date(2026, 12, 29), true],
	["今月", date(2026, 12, null), true],
	["今年", date(2026, null, null), true],
	["明日", date(2026, 12, 30), false],
	["来月", date(2027, 1, null), false],
	["来年", date(2027, null, null), false],
])(
	"今日が2026年12月29日のとき、%sの生年月日は送れる: %s",
	async (_label, birth, ok) => {
		vi.useFakeTimers({
			toFake: ["Date"],
			now: new Date("2026-12-29T03:00:00Z"),
		});
		try {
			const { calls } = fakeServer([person()]);
			render(<PeoplePage />);
			const dialog = await openDialog();
			await fill(dialog, {
				name: "見本",
				birth: [
					String(birth.year),
					birth.month ? String(birth.month) : "",
					birth.day ? String(birth.day) : "",
				],
			});
			await submit(dialog);
			if (ok) await waitFor(() => expect(puts(calls)).toHaveLength(1));
			else {
				expect(within(dialog).getByText(FUTURE)).toBeTruthy();
				expect(puts(calls)).toHaveLength(0);
			}
		} finally {
			vi.useRealTimers();
		}
	},
);

test("存命状況が故人以外のときは、没年月日に未来の日付が残っていても送れる", async () => {
	const { calls } = fakeServer([person()]);
	render(<PeoplePage />);
	const dialog = await openDialog();
	await userEvent.click(within(dialog).getByRole("radio", { name: "故人" }));
	await fill(dialog, { name: "見本", death: ["2999", "", ""] });
	await userEvent.click(within(dialog).getByRole("radio", { name: "存命" }));
	await submit(dialog);
	await waitFor(() => expect(puts(calls)).toHaveLength(1));
	expect(puts(calls)[0]?.body).toMatchObject({ deathDate: null });
});

test("両方の日付が未来なら、両方の下に文を出す", async () => {
	fakeServer([person()]);
	render(<PeoplePage />);
	const dialog = await openDialog();
	await userEvent.click(within(dialog).getByRole("radio", { name: "故人" }));
	await fill(dialog, {
		name: "見本",
		birth: ["2998", "", ""],
		death: ["2999", "", ""],
	});
	await submit(dialog);
	expect(within(dialog).getAllByText(FUTURE)).toHaveLength(2);
});

test("氏名が101文字の誤りは、100文字に直すと消え、101文字に戻すとまた出る", async () => {
	fakeServer([person()]);
	render(<PeoplePage />);
	const dialog = await openDialog();
	const LONG = "100文字以内で入力してください";
	await userEvent.click(field(dialog, "氏名"));
	await userEvent.paste("あ".repeat(101));
	await submit(dialog);
	expect(within(dialog).getByText(LONG)).toBeTruthy();
	await userEvent.type(field(dialog, "氏名"), "{Backspace}");
	expect(within(dialog).queryByText(LONG)).toBeNull();
	await userEvent.type(field(dialog, "氏名"), "あ");
	expect(within(dialog).getByText(LONG)).toBeTruthy();
});

test("誤りの種類が変わったら、新しい文に替わる", async () => {
	fakeServer([person()]);
	render(<PeoplePage />);
	const dialog = await openDialog();
	await fill(dialog, { name: "見本", birth: ["2999", "2", "30"] });
	await submit(dialog);
	expect(within(dialog).getByText("正しい日付を入力してください")).toBeTruthy();
	await userEvent.clear(field(dialog, "生年月日の日"));
	await userEvent.type(field(dialog, "生年月日の日"), "28");
	expect(within(dialog).queryByText("正しい日付を入力してください")).toBeNull();
	expect(within(dialog).getByText(FUTURE)).toBeTruthy();
});

test("生年月日を変えて没年月日の誤りが消えても、戻すとまた出る。生年月日の誤りだけのときは、没年月日の文を出さない", async () => {
	fakeServer([person()]);
	render(<PeoplePage />);
	const dialog = await openDialog();
	await userEvent.click(within(dialog).getByRole("radio", { name: "故人" }));
	const BEFORE = "生年月日以後の日付を入力してください";
	await fill(dialog, {
		name: "見本",
		birth: ["1950", "", ""],
		death: ["1940", "", ""],
	});
	await submit(dialog);
	expect(within(dialog).getByText(BEFORE)).toBeTruthy();
	await userEvent.clear(field(dialog, "生年月日の年"));
	await userEvent.type(field(dialog, "生年月日の年"), "1930");
	expect(within(dialog).queryByText(BEFORE)).toBeNull();
	await userEvent.clear(field(dialog, "生年月日の年"));
	await userEvent.type(field(dialog, "生年月日の年"), "1960");
	expect(within(dialog).getByText(BEFORE)).toBeTruthy();
});

test("生年月日だけが誤りだったとき、直した後に没年月日が生年月日より前になっても、次に「登録」を押すまで出さない", async () => {
	const { calls } = fakeServer([person()]);
	render(<PeoplePage />);
	const dialog = await openDialog();
	await userEvent.click(within(dialog).getByRole("radio", { name: "故人" }));
	await fill(dialog, {
		name: "見本",
		birth: ["2999", "", ""],
		death: ["1940", "", ""],
	});
	await submit(dialog);
	expect(within(dialog).getByText(FUTURE)).toBeTruthy();
	await userEvent.clear(field(dialog, "生年月日の年"));
	await userEvent.type(field(dialog, "生年月日の年"), "1950");
	expect(within(dialog).queryByText(FUTURE)).toBeNull();
	expect(
		within(dialog).queryByText("生年月日以後の日付を入力してください"),
	).toBeNull();
	await submit(dialog);
	expect(
		within(dialog).getByText("生年月日以後の日付を入力してください"),
	).toBeTruthy();
	expect(puts(calls)).toHaveLength(0);
});

test("関係のない欄を変えても、誤りの文は残る。閉じて開き直すと、文は出ていない", async () => {
	fakeServer([person()]);
	render(<PeoplePage />);
	let dialog = await openDialog();
	await fill(dialog, { name: "見本", birth: ["1901", "2", "30"] });
	await submit(dialog);
	await userEvent.click(within(dialog).getByRole("radio", { name: "女性" }));
	await userEvent.type(field(dialog, "氏名"), "x");
	expect(within(dialog).getByText("正しい日付を入力してください")).toBeTruthy();
	await userEvent.click(within(dialog).getByRole("button", { name: "やめる" }));
	dialog = await openDialog();
	expect(within(dialog).queryByText("正しい日付を入力してください")).toBeNull();
	expect(field(dialog, "生年月日の年").getAttribute("aria-invalid")).toBe(
		"false",
	);
});

test("外側を押して閉じてから開き直すと、性別と存命状況も最初に戻り、誤りの文は出ていない", async () => {
	fakeServer([person()]);
	render(<PeoplePage />);
	let dialog = await openDialog();
	outside(dialog);
	await userEvent.click(within(dialog).getByRole("radio", { name: "故人" }));
	await userEvent.click(within(dialog).getByRole("radio", { name: "女性" }));
	await submit(dialog);
	expect(within(dialog).getByText("入力してください")).toBeTruthy();
	fireEvent.pointerDown(dialog, { clientX: 10, clientY: 10 });
	fireEvent.click(dialog, { clientX: 10, clientY: 10 });
	expect(screen.queryByRole("dialog")).toBeNull();
	dialog = await openDialog();
	expect(
		(within(dialog).getByRole("radio", { name: "男性" }) as HTMLInputElement)
			.checked,
	).toBe(true);
	expect(
		(within(dialog).getByRole("radio", { name: "存命" }) as HTMLInputElement)
			.checked,
	).toBe(true);
	expect(within(dialog).queryByText("入力してください")).toBeNull();
});

test("送信中に外側を押しても入力は残り、失敗したらモーダルは開いたまま共通の文を出す", async () => {
	let finish: (response: Response) => void = () => {};
	stubApi((call) =>
		call.method === "PUT"
			? new Promise<Response>((resolve) => {
					finish = resolve;
				})
			: Response.json([]),
	);
	render(<PeoplePage />);
	const dialog = await openDialog();
	outside(dialog);
	await fill(dialog, { name: "残る" });
	await submit(dialog);
	fireEvent.pointerDown(dialog, { clientX: 10, clientY: 10 });
	fireEvent.click(dialog, { clientX: 10, clientY: 10 });
	finish(Response.json({ code: "internal_error" }, { status: 500 }));
	expect(
		await within(dialog).findByText(
			"登録できませんでした。もう一度お試しください",
		),
	).toBeTruthy();
	expect(field(dialog, "氏名").value).toBe("残る");
});

test("日付の入力欄から外側へドラッグして離しても閉じない", async () => {
	fakeServer([person()]);
	render(<PeoplePage />);
	const dialog = await openDialog();
	outside(dialog);
	fireEvent.pointerDown(field(dialog, "生年月日の年"), {
		clientX: 200,
		clientY: 200,
	});
	fireEvent.click(dialog, { clientX: 10, clientY: 10 });
	expect(screen.getByRole("dialog")).toBeTruthy();
});

test("0件から登録した後の読み直し中は、読み込み中の表示を出さず、読み終わったら一覧に入れ替える", async () => {
	let registered = false;
	let release: () => void = () => {};
	stubApi((call) => {
		if (call.method === "PUT") {
			registered = true;
			return new Response(null, { status: 204 });
		}
		if (!registered) return Response.json([]);
		return new Promise<Response>((resolve) => {
			release = () =>
				resolve(Response.json([person({ fullName: "新規 次郎" })]));
		});
	});
	render(<PeoplePage />);
	const dialog = await openDialog();
	await fill(dialog, { name: "新規 次郎" });
	await submit(dialog);
	await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
	expect(screen.queryByText("読み込んでいます")).toBeNull();
	expect(screen.queryByText("読み込めませんでした")).toBeNull();
	release();
	expect(await screen.findByText("新規 次郎")).toBeTruthy();
	expect(screen.queryByText("まだ誰もいません")).toBeNull();
});

test("登録した後の読み直しに失敗しても、「もう一度読み込む」で一覧が出る", async () => {
	let registered = false;
	let failing = true;
	stubApi((call) => {
		if (call.method === "PUT") {
			registered = true;
			return new Response(null, { status: 204 });
		}
		if (!registered) return Response.json([person({ fullName: "既存 一郎" })]);
		return failing
			? failure()()
			: Response.json([person({ fullName: "既存 一郎" })]);
	});
	render(<PeoplePage />);
	const dialog = await openDialog();
	await fill(dialog, { name: "見本" });
	await submit(dialog);
	expect(await screen.findByText("読み込めませんでした")).toBeTruthy();
	expect(screen.queryByText("既存 一郎")).toBeNull();
	expect(screen.queryByText("まだ誰もいません")).toBeNull();
	failing = false;
	await userEvent.click(
		screen.getByRole("button", { name: "もう一度読み込む" }),
	);
	expect(await screen.findByText("既存 一郎")).toBeTruthy();
	expect(screen.queryByText("読み込めませんでした")).toBeNull();
});
