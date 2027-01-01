import {
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { act } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { PeoplePage } from "../features/people/people-page.tsx";
import type { Person } from "../features/people/types.ts";

type Call = {
	method: string;
	path: string;
	body: unknown;
	signal: AbortSignal | undefined;
};
type Handler = (call: Call) => Response | Promise<Response> | undefined;

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const C = "33333333-3333-4333-8333-333333333333";

const taro: Person = {
	id: A,
	fullName: "見本 太郎",
	sex: "male",
	lifeStatus: "deceased",
	birthDate: { year: 1901, month: null, day: null },
	deathDate: { year: 1978, month: 4, day: null },
};
const hanako: Person = {
	id: B,
	fullName: "見本 花子",
	sex: "female",
	lifeStatus: "living",
	birthDate: { year: 1908, month: 11, day: 3 },
	deathDate: null,
};
const ichiro: Person = {
	id: C,
	fullName: "架空 一郎",
	sex: "unknown",
	lifeStatus: "unknown",
	birthDate: null,
	deathDate: null,
};

// 時計の針は自分で進める。「素早く2回」の判定が、テストの速さに左右されないようにする
beforeEach(() => vi.useFakeTimers({ toFake: ["Date"] }));
afterEach(() => vi.useRealTimers());
const later = () => vi.setSystemTime(Date.now() + 1000);

// 通信を止めるタイマーを偽の時計にしたテストでも動くように、待ち時間を使わない
const user = userEvent.setup({ delay: null });

const hang = (call: Call) =>
	new Promise<Response>((_, reject) => {
		call.signal?.addEventListener("abort", () =>
			reject(new DOMException("aborted", "AbortError")),
		);
	});
const noContent = () => new Response(null, { status: 204 });
const internalError = () =>
	Response.json({ code: "internal_error" }, { status: 500 });

/**
 * APIの代わり。`on` が返事を返したらそれを使い、undefined なら普通に動く。
 * 削除した人物は除き、`status` は返さない
 */
function fakeServer(initial: Person[], on: Handler = () => undefined) {
	const people = initial.map((p) => ({ ...p }));
	const calls: Call[] = [];
	vi.stubGlobal("fetch", async (input: unknown, init?: RequestInit) => {
		const request = input instanceof Request ? input : undefined;
		const body = init?.body ?? (await request?.text());
		const call: Call = {
			method: init?.method ?? request?.method ?? "GET",
			path: new URL(String(request?.url ?? input), "http://localhost").pathname,
			body: typeof body === "string" && body ? JSON.parse(body) : undefined,
			signal: init?.signal ?? request?.signal ?? undefined,
		};
		calls.push(call);
		const custom = on(call);
		if (custom) return custom;
		if (call.method === "PUT") {
			const id = call.path.split("/").at(-1) as string;
			const { status, ...rest } = call.body as Omit<Person, "id"> & {
				status: string;
			};
			const index = people.findIndex((p) => p.id === id);
			if (status === "deleted") {
				if (index >= 0) people.splice(index, 1);
			} else if (index >= 0) people[index] = { id, ...rest };
			else people.unshift({ id, ...rest });
			return noContent();
		}
		return Response.json(people);
	});
	return {
		calls,
		puts: () => calls.filter((call) => call.method === "PUT"),
		gets: () => calls.filter((call) => call.method === "GET"),
	};
}

const names = () =>
	screen
		.getAllByRole("row")
		.slice(1)
		.map((row) => row.textContent?.slice(0, 5));

async function loaded() {
	await waitFor(() =>
		expect(screen.queryByText("読み込んでいます")).toBeNull(),
	);
}

async function openDetail(name: string) {
	await loaded();
	await user.click(
		await screen.findByRole("button", { name: `${name}さんの詳細` }),
	);
	const dialog = screen.getByRole("dialog", { name: "人物詳細" });
	later();
	return dialog;
}
async function openDelete(name: string) {
	await loaded();
	await user.click(
		await screen.findByRole("button", { name: `${name}さんを削除` }),
	);
	const dialog = screen.getByRole("dialog", {
		name: `${name}さんを削除しますか？`,
	});
	later();
	return dialog;
}
const button = (dialog: HTMLElement, name: string) =>
	within(dialog).getByRole("button", { name }) as HTMLButtonElement;
const field = (dialog: HTMLElement, name: string) =>
	within(dialog).getByRole("textbox", { name }) as HTMLInputElement;
const outside = (dialog: HTMLElement) =>
	vi.spyOn(dialog, "getBoundingClientRect").mockReturnValue({
		left: 100,
		right: 600,
		top: 100,
		bottom: 500,
	} as DOMRect);
const clickOutside = (dialog: HTMLElement, detail = 0) => {
	fireEvent.pointerDown(dialog, { clientX: 10, clientY: 10, detail });
	fireEvent.click(dialog, { clientX: 10, clientY: 10, detail });
};
const cancel = (dialog: HTMLElement) =>
	dialog.dispatchEvent(new Event("cancel", { cancelable: true }));
const detailBody = (change: object = {}) => ({
	status: "active",
	fullName: "見本 太郎",
	sex: "male",
	lifeStatus: "deceased",
	birthDate: { year: 1901, month: null, day: null },
	deathDate: { year: 1978, month: 4, day: null },
	...change,
});

/** 読み直しを、好きなときに終わらせる */
function heldReload() {
	let release: () => void = () => {};
	let holding = false;
	return {
		hold: () => {
			holding = true;
		},
		on: (call: Call) =>
			holding && call.method === "GET"
				? new Promise<Response>((resolve) => {
						release = () => resolve(Response.json([]));
					})
				: undefined,
		release: () => release(),
	};
}

test("一覧の各行に、氏名入りの名前を持つ「詳細」と「削除」のボタンがある", async () => {
	fakeServer([taro, hanako]);
	render(<PeoplePage />);
	await loaded();
	for (const name of ["見本 太郎", "見本 花子"]) {
		expect(
			(await screen.findByRole("button", { name: `${name}さんの詳細` }))
				.textContent,
		).toBe("詳細");
		expect(
			screen.getByRole("button", { name: `${name}さんを削除` }).textContent,
		).toBe("削除");
	}
});

test("「詳細」で5項目が入ったモーダルが開く。分からない日付は空の欄で、題名が選ばれ、読み直しはしない", async () => {
	const server = fakeServer([taro, hanako]);
	render(<PeoplePage />);
	const dialog = await openDetail("見本 太郎");
	expect(field(dialog, "氏名").value).toBe("見本 太郎");
	expect(
		(within(dialog).getByRole("radio", { name: "男性" }) as HTMLInputElement)
			.checked,
	).toBe(true);
	expect(
		(within(dialog).getByRole("radio", { name: "故人" }) as HTMLInputElement)
			.checked,
	).toBe(true);
	expect(
		["年", "月", "日"].map((u) => field(dialog, `生年月日の${u}`).value),
	).toEqual(["1901", "", ""]);
	expect(
		["年", "月", "日"].map((u) => field(dialog, `没年月日の${u}`).value),
	).toEqual(["1978", "4", ""]);
	expect(field(dialog, "没年月日の年").disabled).toBe(false);
	expect(button(dialog, "保存")).toBeTruthy();
	expect(document.activeElement).toBe(
		within(dialog).getByRole("heading", { name: "人物詳細" }),
	);
	expect(server.gets()).toHaveLength(1);
});

test("性別と存命状況が不明の人物は、日付が空の欄で開く", async () => {
	fakeServer([taro, ichiro]);
	render(<PeoplePage />);
	const dialog = await openDetail("架空 一郎");
	expect(
		(
			within(dialog).getAllByRole("radio", {
				name: "不明",
			}) as HTMLInputElement[]
		).map((r) => r.checked),
	).toEqual([true, true]);
	expect(field(dialog, "生年月日の年").value).toBe("");
	expect(field(dialog, "没年月日の年").disabled).toBe(true);
});

test("直して保存すると、一覧の同じ位置に出る。読み直してから閉じ、開き直しても残る", async () => {
	const server = fakeServer([taro, hanako, ichiro]);
	render(<PeoplePage />);
	const dialog = await openDetail("見本 花子");
	await user.clear(field(dialog, "氏名"));
	await user.type(field(dialog, "氏名"), "直した 花子");
	await user.click(button(dialog, "保存"));

	await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
	expect(server.puts()).toHaveLength(1);
	expect(server.puts()[0]?.path).toBe(`/api/people/${B}`);
	expect(server.puts()[0]?.body).toEqual({
		status: "active",
		fullName: "直した 花子",
		sex: "female",
		lifeStatus: "living",
		birthDate: { year: 1908, month: 11, day: 3 },
		deathDate: null,
	});
	expect(names()).toEqual(["見本 太郎", "直した 花", "架空 一郎"]);

	const again = await openDetail("直した 花子");
	expect(field(again, "氏名").value).toBe("直した 花子");
});

test("何も変えなくても、保存を押すと送る", async () => {
	const server = fakeServer([taro]);
	render(<PeoplePage />);
	const dialog = await openDetail("見本 太郎");
	await user.click(button(dialog, "保存"));
	await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
	expect(server.puts()[0]?.body).toEqual(detailBody());
});

test("故人以外に直して保存すると、没年月日は送らない", async () => {
	const server = fakeServer([taro]);
	render(<PeoplePage />);
	const dialog = await openDetail("見本 太郎");
	await user.click(within(dialog).getByRole("radio", { name: "存命" }));
	await user.click(button(dialog, "保存"));
	await waitFor(() => expect(server.puts()).toHaveLength(1));
	expect(server.puts()[0]?.body).toEqual(
		detailBody({ lifeStatus: "living", deathDate: null }),
	);
});

test("保存した後は、一覧の読み直しが終わるまで、氏名を含むどの欄も触れず、閉じない", async () => {
	const reload = heldReload();
	const server = fakeServer([taro], reload.on);
	render(<PeoplePage />);
	const dialog = await openDetail("見本 太郎");
	reload.hold();
	outside(dialog);
	await user.click(button(dialog, "保存"));
	await waitFor(() => expect(server.gets()).toHaveLength(2));

	for (const box of within(dialog).getAllByRole("textbox"))
		expect((box as HTMLInputElement).disabled).toBe(true);
	for (const radio of within(dialog).getAllByRole("radio"))
		expect((radio as HTMLInputElement).disabled).toBe(true);
	for (const b of within(dialog).getAllByRole("button"))
		expect((b as HTMLButtonElement).disabled).toBe(true);
	const esc = new Event("cancel", { cancelable: true });
	dialog.dispatchEvent(esc);
	expect(esc.defaultPrevented).toBe(true);
	clickOutside(dialog);
	expect(screen.getByRole("dialog")).toBeTruthy();

	await act(async () => reload.release());
	await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

test("保存して読み直しに失敗したら、閉じて、読み込みの失敗の表示を出し、見出しを選ぶ", async () => {
	let failing = false;
	fakeServer([taro], (call) =>
		failing && call.method === "GET" ? internalError() : undefined,
	);
	render(<PeoplePage />);
	const dialog = await openDetail("見本 太郎");
	failing = true;
	await user.click(button(dialog, "保存"));
	await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
	expect(await screen.findByText("読み込めませんでした")).toBeTruthy();
	expect(document.activeElement).toBe(
		screen.getByRole("heading", { level: 1 }),
	);
});

test("保存に成功すると、押したボタンがまだあれば、閉じた後にそのボタンを選ぶ", async () => {
	fakeServer([taro, hanako]);
	render(<PeoplePage />);
	const dialog = await openDetail("見本 花子");
	await user.click(button(dialog, "保存"));
	await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
	expect(document.activeElement).toBe(
		screen.getByRole("button", { name: "見本 花子さんの詳細" }),
	);
});

test.each(["×", "閉じる", "Escキー", "外側"])(
	"詳細を「%s」で閉じると、送らず、入力は捨て、押したボタンを選ぶ",
	async (how) => {
		const server = fakeServer([taro]);
		render(<PeoplePage />);
		const dialog = await openDetail("見本 太郎");
		outside(dialog);
		await user.type(field(dialog, "氏名"), "途中");
		const closers = within(dialog).getAllByRole("button", { name: "閉じる" });
		expect(closers).toHaveLength(2);
		if (how === "×") await user.click(closers[0] as HTMLElement);
		else if (how === "閉じる") await user.click(closers[1] as HTMLElement);
		else if (how === "Escキー") cancel(dialog);
		else clickOutside(dialog);

		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
		expect(server.puts()).toHaveLength(0);
		expect(server.gets()).toHaveLength(1);
		expect(document.activeElement).toBe(
			screen.getByRole("button", { name: "見本 太郎さんの詳細" }),
		);
		const again = await openDetail("見本 太郎");
		expect(field(again, "氏名").value).toBe("見本 太郎");
	},
);

test("入力の誤りは、登録と同じ文を欄の下に出し、送らない", async () => {
	const server = fakeServer([taro]);
	render(<PeoplePage />);
	const dialog = await openDetail("見本 太郎");
	await user.clear(field(dialog, "氏名"));
	await user.clear(field(dialog, "生年月日の年"));
	await user.type(field(dialog, "生年月日の月"), "5");
	await user.click(button(dialog, "保存"));
	expect(within(dialog).getByText("入力してください")).toBeTruthy();
	expect(within(dialog).getByText("年を入力してください")).toBeTruthy();
	expect(server.puts()).toHaveLength(0);
});

test("APIが返す入力の誤りは、欄の下に出し、開いたまま。閉じても読み直さない", async () => {
	const server = fakeServer([taro], (call) =>
		call.method === "PUT"
			? Response.json(
					{
						code: "invalid_input",
						fields: [
							{
								path: ["fullName"],
								code: "too_small",
								origin: "string",
								minimum: 1,
							},
						],
					},
					{ status: 400 },
				)
			: undefined,
	);
	render(<PeoplePage />);
	const dialog = await openDetail("見本 太郎");
	await user.type(field(dialog, "氏名"), "あ");
	await user.click(button(dialog, "保存"));
	expect(await within(dialog).findByText("入力してください")).toBeTruthy();
	expect(
		within(dialog).queryByText("保存できませんでした。もう一度お試しください"),
	).toBeNull();
	expect(field(dialog, "氏名").value).toBe("見本 太郎あ");

	await user.click(
		within(dialog).getAllByRole("button", { name: "閉じる" })[1] as HTMLElement,
	);
	await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
	expect(server.gets()).toHaveLength(1);
});

test("出す欄のない400で保存が断られたら、決めた文を出して開いたままで、入力は残る", async () => {
	fakeServer([taro], (call) =>
		call.method === "PUT"
			? Response.json({ code: "invalid_input", fields: [] }, { status: 400 })
			: undefined,
	);
	render(<PeoplePage />);
	const dialog = await openDetail("見本 太郎");
	await user.type(field(dialog, "氏名"), "あ");
	await user.click(button(dialog, "保存"));
	expect(
		await within(dialog).findByText(
			"保存できませんでした。もう一度お試しください",
		),
	).toBeTruthy();
	expect(screen.getByRole("dialog")).toBeTruthy();
	expect(field(dialog, "氏名").value).toBe("見本 太郎あ");
});

test.each([
	["500", () => internalError()],
	[
		"通信の失敗",
		() => {
			throw new TypeError("fetch failed");
		},
	],
])(
	"保存が%sで失敗すると、決めた文を出して開いたままで、入力は残る",
	async (_name, fail) => {
		const server = fakeServer([taro], (call) =>
			call.method === "PUT" ? (fail() as Response) : undefined,
		);
		render(<PeoplePage />);
		const dialog = await openDetail("見本 太郎");
		await user.type(field(dialog, "氏名"), "あ");
		await user.click(button(dialog, "保存"));
		expect(
			await within(dialog).findByText(
				"保存できませんでした。もう一度お試しください",
			),
		).toBeTruthy();
		expect(screen.getByRole("dialog")).toBeTruthy();
		expect(field(dialog, "氏名").value).toBe("見本 太郎あ");
		expect(field(dialog, "氏名").disabled).toBe(false);
		expect(server.gets()).toHaveLength(1);
	},
);

test("一度でも保存に失敗したら、その後に入力の誤りがあっても、閉じるときに読み直し、読み終わってから閉じる", async () => {
	const reload = heldReload();
	let mode: "fail" | "invalid" | "ok" = "fail";
	const server = fakeServer([taro], (call) => {
		if (call.method === "PUT" && mode === "fail") return internalError();
		if (call.method === "PUT" && mode === "invalid")
			return Response.json(
				{
					code: "invalid_input",
					fields: [
						{
							path: ["fullName"],
							code: "too_small",
							origin: "string",
							minimum: 1,
						},
					],
				},
				{ status: 400 },
			);
		return reload.on(call);
	});
	render(<PeoplePage />);
	const dialog = await openDetail("見本 太郎");
	await user.click(button(dialog, "保存"));
	await within(dialog).findByText(
		"保存できませんでした。もう一度お試しください",
	);
	mode = "invalid";
	await user.click(button(dialog, "保存"));
	await within(dialog).findByText("入力してください");

	reload.hold();
	await user.click(
		within(dialog).getAllByRole("button", { name: "閉じる" })[1] as HTMLElement,
	);
	await waitFor(() => expect(server.gets()).toHaveLength(2));
	expect(screen.getByRole("dialog")).toBeTruthy();
	expect(field(dialog, "氏名").disabled).toBe(true);
	await act(async () => reload.release());
	await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
	mode = "ok";
});

test("失敗した後に閉じるときの読み直しに失敗したら、閉じて、読み込みの失敗の表示を出す", async () => {
	let failing = false;
	fakeServer([taro], (call) => {
		if (call.method === "PUT") return internalError();
		return failing ? internalError() : undefined;
	});
	render(<PeoplePage />);
	const dialog = await openDetail("見本 太郎");
	await user.click(button(dialog, "保存"));
	await within(dialog).findByText(
		"保存できませんでした。もう一度お試しください",
	);
	failing = true;
	cancel(dialog);
	await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
	expect(await screen.findByText("読み込めませんでした")).toBeTruthy();
	expect(document.activeElement).toBe(
		screen.getByRole("heading", { level: 1 }),
	);
});

test("保存の送信中は、氏名を含むどの欄も触れず、閉じられない", async () => {
	let finish: (response: Response) => void = () => {};
	const server = fakeServer([taro], (call) =>
		call.method === "PUT"
			? new Promise<Response>((resolve) => {
					finish = resolve;
				})
			: undefined,
	);
	render(<PeoplePage />);
	const dialog = await openDetail("見本 太郎");
	outside(dialog);
	await user.click(button(dialog, "保存"));
	await waitFor(() => expect(button(dialog, "保存").disabled).toBe(true));
	expect(field(dialog, "氏名").disabled).toBe(true);
	for (const b of within(dialog).getAllByRole("button"))
		expect((b as HTMLButtonElement).disabled).toBe(true);
	const esc = new Event("cancel", { cancelable: true });
	dialog.dispatchEvent(esc);
	expect(esc.defaultPrevented).toBe(true);
	clickOutside(dialog);
	fireEvent.submit(dialog.querySelector("form") as HTMLFormElement);
	expect(screen.getByRole("dialog")).toBeTruthy();
	expect(server.puts()).toHaveLength(1);
	await act(async () => finish(noContent()));
	await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

test("登録の送信中は、氏名の欄も触れない", async () => {
	let finish: (response: Response) => void = () => {};
	fakeServer([taro], (call) =>
		call.method === "PUT"
			? new Promise<Response>((resolve) => {
					finish = resolve;
				})
			: undefined,
	);
	render(<PeoplePage />);
	await loaded();
	await user.click(await screen.findByRole("button", { name: /人物追加/ }));
	const dialog = screen.getByRole("dialog", { name: "人物追加" });
	await user.type(field(dialog, "氏名"), "新規");
	await user.click(button(dialog, "登録"));
	await waitFor(() => expect(field(dialog, "氏名").disabled).toBe(true));
	await act(async () => finish(noContent()));
	await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

test("「詳細」を素早く2回押しても、2回目は保存も閉じもしない。時間がたてば押せる", async () => {
	const server = fakeServer([taro]);
	render(<PeoplePage />);
	await loaded();
	await user.click(
		await screen.findByRole("button", { name: "見本 太郎さんの詳細" }),
	);
	const dialog = screen.getByRole("dialog", { name: "人物詳細" });
	outside(dialog);
	await user.click(button(dialog, "保存"));
	clickOutside(dialog, 1);
	await user.click(
		within(dialog).getAllByRole("button", { name: "閉じる" })[1] as HTMLElement,
	);
	expect(screen.getByRole("dialog")).toBeTruthy();
	expect(server.puts()).toHaveLength(0);

	later();
	await user.click(button(dialog, "保存"));
	await waitFor(() => expect(server.puts()).toHaveLength(1));
});

test("「削除」を素早く2回押しても、2回目は削除も閉じもしない。時間がたてば押せる", async () => {
	const server = fakeServer([taro, hanako]);
	render(<PeoplePage />);
	await loaded();
	await user.click(
		await screen.findByRole("button", { name: "見本 太郎さんを削除" }),
	);
	const dialog = screen.getByRole("dialog", {
		name: "見本 太郎さんを削除しますか？",
	});
	outside(dialog);
	await user.click(button(dialog, "削除"));
	await user.click(button(dialog, "やめる"));
	clickOutside(dialog, 1);
	expect(screen.getByRole("dialog")).toBeTruthy();
	expect(server.puts()).toHaveLength(0);

	later();
	await user.click(button(dialog, "削除"));
	await waitFor(() => expect(server.puts()).toHaveLength(1));
});

test("削除の確認は、氏名の入った文で、「やめる」が選ばれている。生没年月日などは出さない", async () => {
	fakeServer([taro]);
	render(<PeoplePage />);
	const dialog = await openDelete("見本 太郎");
	expect(dialog.textContent).toBe("見本 太郎さんを削除しますか？やめる削除");
	expect(document.activeElement).toBe(button(dialog, "やめる"));
});

test("削除すると、一覧の値に status を足して送り、読み直してから閉じる。行は消え、見出しが選ばれる", async () => {
	const server = fakeServer([taro, hanako, ichiro]);
	render(<PeoplePage />);
	const dialog = await openDelete("見本 花子");
	await user.click(button(dialog, "削除"));
	await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
	expect(server.puts()).toHaveLength(1);
	expect(server.puts()[0]?.path).toBe(`/api/people/${B}`);
	expect(server.puts()[0]?.body).toEqual({
		status: "deleted",
		fullName: "見本 花子",
		sex: "female",
		lifeStatus: "living",
		birthDate: { year: 1908, month: 11, day: 3 },
		deathDate: null,
	});
	expect(names()).toEqual(["見本 太郎", "架空 一郎"]);
	expect(screen.getByText("2人")).toBeTruthy();
	expect(document.activeElement).toBe(
		screen.getByRole("heading", { level: 1 }),
	);
});

test("最後の1人を削除すると、0件の表示になる", async () => {
	fakeServer([taro]);
	render(<PeoplePage />);
	const dialog = await openDelete("見本 太郎");
	await user.click(button(dialog, "削除"));
	expect(await screen.findByText("まだ誰もいません")).toBeTruthy();
	expect(screen.queryByRole("dialog")).toBeNull();
});

test("削除の後は、読み直しが終わるまで確認を閉じず、操作もできない", async () => {
	const reload = heldReload();
	const server = fakeServer([taro, hanako], reload.on);
	render(<PeoplePage />);
	const dialog = await openDelete("見本 太郎");
	reload.hold();
	outside(dialog);
	await user.click(button(dialog, "削除"));
	await waitFor(() => expect(server.gets()).toHaveLength(2));
	expect(button(dialog, "削除").disabled).toBe(true);
	expect(button(dialog, "やめる").disabled).toBe(true);
	cancel(dialog);
	clickOutside(dialog);
	expect(screen.getByRole("dialog")).toBeTruthy();
	await act(async () => reload.release());
	await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

test("削除して読み直しに失敗したら、閉じて、読み込みの失敗の表示を出す", async () => {
	let failing = false;
	fakeServer([taro], (call) =>
		failing && call.method === "GET" ? internalError() : undefined,
	);
	render(<PeoplePage />);
	const dialog = await openDelete("見本 太郎");
	failing = true;
	await user.click(button(dialog, "削除"));
	await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
	expect(await screen.findByText("読み込めませんでした")).toBeTruthy();
	expect(document.activeElement).toBe(
		screen.getByRole("heading", { level: 1 }),
	);
});

test.each(["やめる", "Escキー", "外側"])(
	"削除の確認を「%s」で閉じると、削除せず、押した「削除」のボタンを選ぶ",
	async (how) => {
		const server = fakeServer([taro]);
		render(<PeoplePage />);
		const dialog = await openDelete("見本 太郎");
		outside(dialog);
		if (how === "やめる") await user.click(button(dialog, "やめる"));
		else if (how === "Escキー") cancel(dialog);
		else clickOutside(dialog);
		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
		expect(server.puts()).toHaveLength(0);
		expect(names()).toEqual(["見本 太郎"]);
		expect(document.activeElement).toBe(
			screen.getByRole("button", { name: "見本 太郎さんを削除" }),
		);
	},
);

test.each([
	["500", () => internalError()],
	[
		"400",
		() => Response.json({ code: "invalid_input", fields: [] }, { status: 400 }),
	],
	[
		"通信の失敗",
		() => {
			throw new TypeError("fetch failed");
		},
	],
])(
	"削除が%sで失敗すると、決めた文を出して開いたままで、「削除」が選ばれる。閉じるときは読み直す",
	async (_name, fail) => {
		const server = fakeServer([taro], (call) =>
			call.method === "PUT" ? (fail() as Response) : undefined,
		);
		render(<PeoplePage />);
		const dialog = await openDelete("見本 太郎");
		await user.click(button(dialog, "削除"));
		expect(
			await within(dialog).findByText(
				"削除できませんでした。もう一度お試しください",
			),
		).toBeTruthy();
		expect(screen.getByRole("dialog")).toBeTruthy();
		await waitFor(() =>
			expect(document.activeElement).toBe(button(dialog, "削除")),
		);
		expect(button(dialog, "削除").disabled).toBe(false);
		expect(server.gets()).toHaveLength(1);

		await user.click(button(dialog, "やめる"));
		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
		expect(server.gets()).toHaveLength(2);
	},
);

test("削除の送信中は、やめるも削除も押せず、閉じられない", async () => {
	let finish: (response: Response) => void = () => {};
	const server = fakeServer([taro], (call) =>
		call.method === "PUT"
			? new Promise<Response>((resolve) => {
					finish = resolve;
				})
			: undefined,
	);
	render(<PeoplePage />);
	const dialog = await openDelete("見本 太郎");
	outside(dialog);
	await user.click(button(dialog, "削除"));
	await waitFor(() => expect(button(dialog, "削除").disabled).toBe(true));
	expect(button(dialog, "やめる").disabled).toBe(true);
	const esc = new Event("cancel", { cancelable: true });
	dialog.dispatchEvent(esc);
	expect(esc.defaultPrevented).toBe(true);
	clickOutside(dialog);
	expect(screen.getByRole("dialog")).toBeTruthy();
	expect(server.puts()).toHaveLength(1);
	await act(async () => finish(noContent()));
	await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

test("100文字の氏名でも、削除の確認に氏名がそのまま入る", async () => {
	const long = "あ".repeat(100);
	fakeServer([{ ...taro, fullName: long }]);
	render(<PeoplePage />);
	const dialog = await openDelete(long);
	expect(within(dialog).getByRole("heading").textContent).toBe(
		`${long}さんを削除しますか？`,
	);
});

/**
 * 通信を止めるための5000msのタイマーだけを、手で鳴らせるものに差し替える。
 * ほかの待ち（Testing Libraryやuser-eventの待ち）は、そのまま動く
 */
function fiveSecondTimer() {
	const realSetTimeout = globalThis.setTimeout;
	const realClearTimeout = globalThis.clearTimeout;
	const pending = new Map<number, () => void>();
	const delays: unknown[] = [];
	let next = 1_000_000;
	vi.stubGlobal(
		"setTimeout",
		(fn: () => void, ms?: number, ...rest: unknown[]) => {
			if (ms !== 5000) return realSetTimeout(fn, ms, ...rest);
			delays.push(ms);
			pending.set(next, fn);
			return next++;
		},
	);
	vi.stubGlobal("clearTimeout", (id: number) => {
		if (pending.delete(id)) return;
		realClearTimeout(id);
	});
	return {
		delays,
		count: () => pending.size,
		fire: async () => {
			await act(async () => {
				for (const [id, fn] of [...pending]) {
					pending.delete(id);
					fn();
				}
			});
		},
	};
}

test("一覧の読み込みは、5秒たっても返事がなければ、読み込みの失敗の表示になる", async () => {
	const timer = fiveSecondTimer();
	fakeServer([taro], hang);
	render(<PeoplePage />);
	expect(await screen.findByText("読み込んでいます")).toBeTruthy();
	expect(timer.delays).toEqual([5000]);
	expect(screen.queryByText("読み込めませんでした")).toBeNull();
	await timer.fire();
	expect(await screen.findByText("読み込めませんでした")).toBeTruthy();
});

test("返事が来たら、5秒のタイマーは止める", async () => {
	const timer = fiveSecondTimer();
	fakeServer([taro]);
	render(<PeoplePage />);
	await screen.findByText("見本 太郎");
	expect(timer.delays).toEqual([5000]);
	expect(timer.count()).toBe(0);
});

test("返事のヘッダーが届いても、本文が5秒たっても終わらなければ、読み込みの失敗の表示になる", async () => {
	const timer = fiveSecondTimer();
	fakeServer([taro], (call) => {
		if (call.method !== "GET") return undefined;
		const stalled = new ReadableStream({
			start(controller) {
				call.signal?.addEventListener("abort", () =>
					controller.error(new DOMException("aborted", "AbortError")),
				);
			},
		});
		return new Response(stalled, {
			headers: { "content-type": "application/json" },
		});
	});
	render(<PeoplePage />);
	expect(await screen.findByText("読み込んでいます")).toBeTruthy();
	await act(async () => {});
	expect(timer.count()).toBe(1);
	await timer.fire();
	expect(await screen.findByText("読み込めませんでした")).toBeTruthy();
});

test("登録は、5秒たっても返事がなければ、登録の失敗の文になり、押し直せる", async () => {
	const timer = fiveSecondTimer();
	fakeServer([taro], (call) =>
		call.method === "PUT" ? hang(call) : undefined,
	);
	render(<PeoplePage />);
	await loaded();
	await user.click(await screen.findByRole("button", { name: /人物追加/ }));
	const dialog = screen.getByRole("dialog", { name: "人物追加" });
	await user.type(field(dialog, "氏名"), "新規");
	await user.click(button(dialog, "登録"));
	expect(within(dialog).queryByRole("alert")).toBeNull();
	expect(timer.count()).toBe(1);
	await timer.fire();
	expect((await within(dialog).findByRole("alert")).textContent).toBe(
		"登録できませんでした。もう一度お試しください",
	);
	expect(button(dialog, "登録").disabled).toBe(false);
});

test("保存は、5秒たっても返事がなければ、保存の失敗の文になる", async () => {
	const timer = fiveSecondTimer();
	fakeServer([taro], (call) =>
		call.method === "PUT" ? hang(call) : undefined,
	);
	render(<PeoplePage />);
	const dialog = await openDetail("見本 太郎");
	await user.click(button(dialog, "保存"));
	expect(within(dialog).queryByRole("alert")).toBeNull();
	expect(timer.count()).toBe(1);
	await timer.fire();
	expect((await within(dialog).findByRole("alert")).textContent).toBe(
		"保存できませんでした。もう一度お試しください",
	);
	expect(button(dialog, "保存").disabled).toBe(false);
});

test("削除は、5秒たっても返事がなければ、削除の失敗の文になる", async () => {
	const timer = fiveSecondTimer();
	fakeServer([taro], (call) =>
		call.method === "PUT" ? hang(call) : undefined,
	);
	render(<PeoplePage />);
	const dialog = await openDelete("見本 太郎");
	await user.click(button(dialog, "削除"));
	expect(within(dialog).queryByRole("alert")).toBeNull();
	expect(timer.count()).toBe(1);
	await timer.fire();
	expect((await within(dialog).findByRole("alert")).textContent).toBe(
		"削除できませんでした。もう一度お試しください",
	);
});

test("保存の後の読み直しが5秒たっても終わらなければ、閉じて、読み込みの失敗の表示を出す", async () => {
	let slow = false;
	const timer = fiveSecondTimer();
	fakeServer([taro], (call) =>
		slow && call.method === "GET" ? hang(call) : undefined,
	);
	render(<PeoplePage />);
	const dialog = await openDetail("見本 太郎");
	slow = true;
	await user.click(button(dialog, "保存"));
	await waitFor(() => expect(timer.count()).toBe(1));
	expect(screen.getByRole("dialog")).toBeTruthy();
	await timer.fire();
	await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
	expect(await screen.findByText("読み込めませんでした")).toBeTruthy();
});

test("削除に失敗した後に押し直して成功すると、読み直してから閉じ、行が消え、見出しが選ばれる", async () => {
	let failing = true;
	const server = fakeServer([taro, hanako], (call) =>
		call.method === "PUT" && failing ? internalError() : undefined,
	);
	render(<PeoplePage />);
	const dialog = await openDelete("見本 太郎");
	await user.click(button(dialog, "削除"));
	await within(dialog).findByText(
		"削除できませんでした。もう一度お試しください",
	);
	failing = false;
	await user.click(button(dialog, "削除"));
	await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
	expect(server.puts()).toHaveLength(2);
	expect(server.puts()[1]?.body).toEqual(detailBody({ status: "deleted" }));
	expect(names()).toEqual(["見本 花子"]);
	expect(document.activeElement).toBe(
		screen.getByRole("heading", { level: 1 }),
	);
});

test("削除に失敗した後に閉じるときの読み直しに失敗したら、閉じて、読み込みの失敗の表示を出す", async () => {
	let failing = false;
	fakeServer([taro], (call) => {
		if (call.method === "PUT") return internalError();
		return failing ? internalError() : undefined;
	});
	render(<PeoplePage />);
	const dialog = await openDelete("見本 太郎");
	await user.click(button(dialog, "削除"));
	await within(dialog).findByText(
		"削除できませんでした。もう一度お試しください",
	);
	failing = true;
	await user.click(button(dialog, "やめる"));
	await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
	expect(await screen.findByText("読み込めませんでした")).toBeTruthy();
	expect(screen.queryByText("まだ誰もいません")).toBeNull();
	expect(document.activeElement).toBe(
		screen.getByRole("heading", { level: 1 }),
	);
});

test.each(["閉じる", "×", "Escキー", "外側"])(
	"保存に失敗した後は、「%s」で閉じるときも、読み直してから閉じる。もう保存はしない",
	async (how) => {
		const reload = heldReload();
		const server = fakeServer([taro], (call) =>
			call.method === "PUT" ? internalError() : reload.on(call),
		);
		render(<PeoplePage />);
		const dialog = await openDetail("見本 太郎");
		await user.click(button(dialog, "保存"));
		await within(dialog).findByText(
			"保存できませんでした。もう一度お試しください",
		);
		expect(server.gets()).toHaveLength(1);
		reload.hold();
		outside(dialog);
		const closers = within(dialog).getAllByRole("button", { name: "閉じる" });
		if (how === "閉じる") await user.click(closers[1] as HTMLElement);
		else if (how === "×") await user.click(closers[0] as HTMLElement);
		else if (how === "Escキー") cancel(dialog);
		else clickOutside(dialog);
		await waitFor(() => expect(server.gets()).toHaveLength(2));
		expect(screen.getByRole("dialog")).toBeTruthy();
		expect(button(dialog, "保存").disabled).toBe(true);
		await act(async () => reload.release());
		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
		expect(server.puts()).toHaveLength(1);
	},
);

test("別の人物の詳細を開くと、前の人物の値と入力の誤りは残っていない", async () => {
	fakeServer([taro, hanako]);
	render(<PeoplePage />);
	const first = await openDetail("見本 太郎");
	await user.clear(field(first, "氏名"));
	await user.click(button(first, "保存"));
	await within(first).findByText("入力してください");
	await user.click(
		within(first).getAllByRole("button", { name: "閉じる" })[1] as HTMLElement,
	);
	await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

	later();
	const second = await openDetail("見本 花子");
	expect(field(second, "氏名").value).toBe("見本 花子");
	expect(within(second).queryByText("入力してください")).toBeNull();
	expect(
		(within(second).getByRole("radio", { name: "女性" }) as HTMLInputElement)
			.checked,
	).toBe(true);
	expect(
		(within(second).getByRole("radio", { name: "存命" }) as HTMLInputElement)
			.checked,
	).toBe(true);
	expect(
		(
			within(second).getByRole("textbox", {
				name: "生年月日の年",
			}) as HTMLInputElement
		).value,
	).toBe("1908");
});

test("故人から存命に直して保存すると、開き直した没年月日の欄は空になる", async () => {
	fakeServer([taro]);
	render(<PeoplePage />);
	const dialog = await openDetail("見本 太郎");
	await user.click(within(dialog).getByRole("radio", { name: "存命" }));
	await user.click(button(dialog, "保存"));
	await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
	expect(screen.getAllByRole("row")[1]?.textContent).toContain("1901年 〜");
	expect(screen.getAllByRole("row")[1]?.textContent).not.toContain("1978");

	later();
	const again = await openDetail("見本 太郎");
	for (const part of ["年", "月", "日"])
		expect(
			(
				within(again).getByRole("textbox", {
					name: `没年月日の${part}`,
				}) as HTMLInputElement
			).value,
		).toBe("");
});
