/// <reference lib="dom" />
import { type Locator, type Page, test as plainTest } from "@playwright/test";
import { expect, test } from "./test.ts";

// 同じDBに何度登録しても、ほかの人物と区別できるようにする
const uniqueName = () => `通し ${Date.now()}`;

test("人物を登録すると、モーダルが閉じて一覧の一番上に出て、開き直しても残る", async ({
	page,
}) => {
	const name = uniqueName();
	await page.goto("/");
	await expect(page).toHaveTitle("家系図");
	await page
		.getByRole("button", { name: /人物追加/ })
		.first()
		.click();

	const dialog = page.getByRole("dialog", { name: "人物追加" });
	await dialog.getByRole("textbox", { name: "氏名" }).fill(name);
	await dialog.getByRole("radio", { name: "故人" }).check({ force: true });
	await dialog.getByRole("textbox", { name: "生年月日の年" }).fill("1901");
	await dialog.getByRole("textbox", { name: "没年月日の年" }).fill("1978");
	await dialog.getByRole("textbox", { name: "没年月日の月" }).fill("4");
	await dialog.getByRole("button", { name: "登録" }).click();

	await expect(dialog).toBeHidden();
	const firstRow = page.getByRole("row").nth(1);
	await expect(firstRow).toContainText(name);
	await expect(firstRow).toContainText("1901年 〜 1978年4月");

	await page.reload();
	await expect(page.getByRole("row").nth(1)).toContainText(name);
});

test("入力に誤りがあると、直すまで登録できない", async ({ page }) => {
	await page.goto("/");
	await page
		.getByRole("button", { name: /人物追加/ })
		.first()
		.click();
	const dialog = page.getByRole("dialog", { name: "人物追加" });
	await dialog.getByRole("button", { name: "登録" }).click();
	await expect(dialog.getByText("入力してください")).toBeVisible();

	// 送らずに、画面で止める。直すと登録できる
	const name = uniqueName();
	await dialog.getByRole("textbox", { name: "氏名" }).fill(name);
	await dialog.getByRole("textbox", { name: "生年月日の年" }).fill("1901");
	await dialog.getByRole("textbox", { name: "生年月日の月" }).fill("2");
	await dialog.getByRole("textbox", { name: "生年月日の日" }).fill("30");
	await dialog.getByRole("button", { name: "登録" }).click();
	await expect(dialog.getByText("正しい日付を入力してください")).toBeVisible();
	await expect(dialog).toBeVisible();

	await dialog.getByRole("textbox", { name: "生年月日の日" }).fill("28");
	await dialog.getByRole("button", { name: "登録" }).click();
	await expect(dialog).toBeHidden();
	await expect(page.getByRole("row").nth(1)).toContainText(name);
});

test("幅900px以下では氏名と生没年月日とアイコンだけを出し、901pxでは表と文字のボタンを出す", async ({
	page,
}) => {
	const name = uniqueName();
	await page.goto("/");
	await page
		.getByRole("button", { name: /人物追加/ })
		.first()
		.click();
	const dialog = page.getByRole("dialog", { name: "人物追加" });
	await dialog.getByRole("textbox", { name: "氏名" }).fill(name);
	await dialog.getByRole("textbox", { name: "生年月日の年" }).fill("1955");
	await dialog.getByRole("button", { name: "登録" }).click();
	await expect(dialog).toBeHidden();

	// 幅が狭いと見出しの行がなくなるので、行は氏名で探す
	const row = page.getByRole("row").filter({ hasText: name });
	const detail = row.getByRole("button", { name: `${name}さんの詳細` });
	const remove = row.getByRole("button", { name: `${name}さんを削除` });
	await page.setViewportSize({ width: 901, height: 800 });
	await expect(page.getByRole("columnheader", { name: "性別" })).toBeVisible();
	await expect(row.getByText("男性")).toBeVisible();
	await expect(row.getByText("存命", { exact: true })).toBeVisible();
	await expect(detail).toHaveText("詳細");
	await expect(remove).toHaveText("削除");
	await expect(detail.locator("svg")).toBeHidden();
	await expect(remove.locator("svg")).toBeHidden();

	await page.setViewportSize({ width: 900, height: 800 });
	await expect(page.getByRole("columnheader", { name: "性別" })).toBeHidden();
	await expect(row.getByText("男性")).toBeHidden();
	await expect(row.getByText("存命", { exact: true })).toBeHidden();
	await expect(row.getByText(name)).toBeVisible();
	await expect(row.getByText("1955年 〜")).toBeVisible();
	await expect(detail.locator("svg")).toBeVisible();
	await expect(remove.locator("svg")).toBeVisible();
	await expect(detail.getByText("詳細")).toBeHidden();
	for (const icon of [detail, remove]) {
		const box = await icon.boundingBox();
		expect(box?.width).toBe(44);
		expect(box?.height).toBe(44);
	}
});

const openDialog = async (page: Page) => {
	await page
		.getByRole("button", { name: /人物追加/ })
		.first()
		.click();
	return page.getByRole("dialog", { name: "人物追加" });
};

test("同じ氏名も登録でき、あとから登録した人物が上に出る。開き直すと入力は空に戻る", async ({
	page,
}) => {
	const name = uniqueName();
	await page.goto("/");
	for (const birthYear of ["1950", "1960"]) {
		const dialog = await openDialog(page);
		await expect(dialog.getByRole("textbox", { name: "氏名" })).toHaveValue("");
		await expect(dialog.getByRole("radio", { name: "男性" })).toBeChecked();
		await expect(dialog.getByRole("radio", { name: "存命" })).toBeChecked();
		await expect(
			dialog.getByRole("textbox", { name: "没年月日の年" }),
		).toBeDisabled();
		await dialog.getByRole("textbox", { name: "氏名" }).fill(` ${name} `);
		await dialog.getByRole("textbox", { name: "生年月日の年" }).fill(birthYear);
		await dialog.getByRole("button", { name: "登録" }).click();
		await expect(dialog).toBeHidden();
	}
	const rows = page.getByRole("row").filter({ hasText: name });
	await expect(rows).toHaveCount(2);
	await expect(rows.nth(0)).toContainText("1960年 〜");
	await expect(rows.nth(1)).toContainText("1950年 〜");
	await expect(page.getByRole("row").nth(1)).toContainText("1960年 〜");
});

test("没年月日は故人のときだけ保存され、故人以外に変えると保存されない", async ({
	page,
}) => {
	const name = uniqueName();
	await page.goto("/");
	const dialog = await openDialog(page);
	await dialog.getByRole("textbox", { name: "氏名" }).fill(name);
	await dialog.getByRole("radio", { name: "故人" }).check({ force: true });
	await dialog.getByRole("textbox", { name: "生年月日の年" }).fill("1901");
	await dialog.getByRole("textbox", { name: "没年月日の年" }).fill("1978");
	await dialog.getByRole("radio", { name: "存命" }).check({ force: true });
	await expect(
		dialog.getByRole("textbox", { name: "没年月日の年" }),
	).toBeDisabled();
	await expect(
		dialog.getByRole("textbox", { name: "没年月日の年" }),
	).toHaveValue("1978");
	await dialog.getByRole("button", { name: "登録" }).click();
	await expect(dialog).toBeHidden();

	await page.reload();
	const row = page.getByRole("row").filter({ hasText: name });
	await expect(row).toContainText("1901年 〜");
	await expect(row).not.toContainText("1978");
});

test("Escキーで確認なしに閉じ、入力は捨てる", async ({ page }) => {
	await page.goto("/");
	let dialog = await openDialog(page);
	await dialog.getByRole("textbox", { name: "氏名" }).fill("途中");
	await page.keyboard.press("Escape");
	await expect(dialog).toBeHidden();

	dialog = await openDialog(page);
	await expect(dialog.getByRole("textbox", { name: "氏名" })).toHaveValue("");
});

test("幅700pxでは、モーダルの生年月日と没年月日が縦に並び、701pxでは横に並ぶ", async ({
	page,
}) => {
	await page.setViewportSize({ width: 701, height: 900 });
	await page.goto("/");
	const dialog = await openDialog(page);
	const birth = dialog.getByRole("textbox", { name: "生年月日の年" });
	const death = dialog.getByRole("textbox", { name: "没年月日の年" });
	const top = async (locator: typeof birth) =>
		(await locator.boundingBox())?.y ?? Number.NaN;
	expect(await top(birth)).toBe(await top(death));

	await page.setViewportSize({ width: 700, height: 900 });
	await expect
		.poll(async () => (await top(death)) > (await top(birth)))
		.toBe(true);
});

test("開いた直後は氏名の欄にフォーカスがあり、そのまま入力できる", async ({
	page,
}) => {
	await page.goto("/");
	const dialog = await openDialog(page);
	await expect(dialog.getByRole("textbox", { name: "氏名" })).toBeFocused();
	await page.keyboard.type("そのまま入力");
	await expect(dialog.getByRole("textbox", { name: "氏名" })).toHaveValue(
		"そのまま入力",
	);
});

test("外側を押すと確認なしで閉じて入力を捨てる。入力欄から外側へドラッグして離しても閉じない", async ({
	page,
}) => {
	await page.goto("/");
	let dialog = await openDialog(page);
	const name = dialog.getByRole("textbox", { name: "氏名" });
	await name.fill("途中");
	const box = await name.boundingBox();
	if (!box) throw new Error("氏名の欄が見つからない");
	await page.mouse.move(box.x + 5, box.y + 5);
	await page.mouse.down();
	await page.mouse.move(2, 2);
	await page.mouse.up();
	await expect(dialog).toBeVisible();

	await page.mouse.click(2, 2);
	await expect(dialog).toBeHidden();

	dialog = await openDialog(page);
	await expect(dialog.getByRole("textbox", { name: "氏名" })).toHaveValue("");
});

test("誤りの文が消えても場所を空けておき、ほかの欄やボタンの位置が動かない", async ({
	page,
}) => {
	await page.goto("/");
	const dialog = await openDialog(page);
	await dialog.getByRole("textbox", { name: "氏名" }).fill(uniqueName());
	await dialog.getByRole("textbox", { name: "生年月日の年" }).fill("1901");
	await dialog.getByRole("textbox", { name: "生年月日の月" }).fill("2");
	await dialog.getByRole("textbox", { name: "生年月日の日" }).fill("30");
	await dialog.getByRole("button", { name: "登録" }).click();
	await expect(dialog.getByText("正しい日付を入力してください")).toBeVisible();

	const submit = dialog.getByRole("button", { name: "登録" });
	const death = dialog.getByRole("textbox", { name: "没年月日の年" });
	const y = async () => [
		(await submit.boundingBox())?.y,
		(await death.boundingBox())?.y,
		(await dialog.boundingBox())?.y,
	];
	const before = await y();
	await dialog.getByRole("textbox", { name: "生年月日の日" }).fill("28");
	await expect(dialog.getByText("正しい日付を入力してください")).toBeHidden();
	expect(await y()).toEqual(before);
});

test("未来の日付は、送らずに画面で止める", async ({ page }) => {
	await page.goto("/");
	const dialog = await openDialog(page);
	await dialog.getByRole("textbox", { name: "氏名" }).fill(uniqueName());
	await dialog.getByRole("textbox", { name: "生年月日の年" }).fill("2999");
	await dialog.getByRole("button", { name: "登録" }).click();
	await expect(
		dialog.getByText("今日までの日付を入力してください"),
	).toBeVisible();
});

type Input = {
	status: "active" | "deleted";
	fullName: string;
	sex: "male" | "female" | "unknown";
	lifeStatus: "living" | "deceased" | "unknown";
	birthDate: { year: number; month: number | null; day: number | null } | null;
	deathDate: { year: number; month: number | null; day: number | null } | null;
};
const input = (change: Partial<Input> = {}): Input => ({
	status: "active",
	fullName: "通し",
	sex: "male",
	lifeStatus: "living",
	birthDate: null,
	deathDate: null,
	...change,
});
/** 画面を通さずに人物を登録する */
async function register(page: Page, person: Partial<Input>) {
	const id = crypto.randomUUID();
	const response = await page.request.put(`/api/people/${id}`, {
		data: input(person),
	});
	expect(response.status()).toBe(204);
	return id;
}
const rowOf = (page: Page, name: string) =>
	page.getByRole("row").filter({ hasText: name });

test("詳細で5項目を見て、直して保存すると、一覧の同じ位置に出て、開き直しても残る", async ({
	page,
}) => {
	const name = uniqueName();
	await register(page, {
		fullName: name,
		sex: "female",
		lifeStatus: "deceased",
		birthDate: { year: 1901, month: null, day: null },
		deathDate: { year: 1978, month: 4, day: null },
	});
	await register(page, { fullName: uniqueName().replace("通し", "他の人") });
	await page.goto("/");
	const position = async () =>
		(await page.getByRole("row").allTextContents()).findIndex((text) =>
			text.startsWith(name),
		);
	await expect(rowOf(page, name)).toBeVisible();
	const before = await position();
	expect(before).toBeGreaterThan(0);

	await rowOf(page, name)
		.getByRole("button", { name: `${name}さんの詳細` })
		.click();
	const dialog = page.getByRole("dialog", { name: "人物詳細" });
	await expect(dialog.getByRole("heading", { name: "人物詳細" })).toBeFocused();
	// 開いた直後の操作は、2回目の押下として無視される
	await page.waitForTimeout(600);
	await expect(dialog.getByRole("textbox", { name: "氏名" })).toHaveValue(name);
	await expect(dialog.getByRole("radio", { name: "女性" })).toBeChecked();
	await expect(dialog.getByRole("radio", { name: "故人" })).toBeChecked();
	await expect(
		dialog.getByRole("textbox", { name: "生年月日の年" }),
	).toHaveValue("1901");
	await expect(
		dialog.getByRole("textbox", { name: "生年月日の月" }),
	).toHaveValue("");
	await expect(
		dialog.getByRole("textbox", { name: "没年月日の月" }),
	).toHaveValue("4");

	await dialog.getByRole("textbox", { name: "氏名" }).fill(`${name} 直`);
	await dialog.getByRole("textbox", { name: "生年月日の月" }).fill("2");
	await dialog.getByRole("button", { name: "保存" }).click();
	await expect(dialog).toBeHidden();
	await expect(rowOf(page, `${name} 直`)).toContainText(
		"1901年2月 〜 1978年4月",
	);
	expect(await position()).toBe(before);
	await expect(
		rowOf(page, `${name} 直`).getByRole("button", { name: /の詳細/ }),
	).toBeFocused();

	await page.reload();
	await expect(rowOf(page, `${name} 直`)).toBeVisible();
	expect(await position()).toBe(before);
	await expect(rowOf(page, `${name} 直`)).toContainText(
		"1901年2月 〜 1978年4月",
	);
});

test("詳細は、閉じるボタン、Escキー、外側で、変更せずに閉じる", async ({
	page,
}) => {
	const name = uniqueName();
	await register(page, { fullName: name });
	await page.goto("/");
	const open = async () => {
		await rowOf(page, name)
			.getByRole("button", { name: `${name}さんの詳細` })
			.click();
		const dialog = page.getByRole("dialog", { name: "人物詳細" });
		await page.waitForTimeout(600);
		await dialog.getByRole("textbox", { name: "氏名" }).fill("途中");
		return dialog;
	};
	let dialog = await open();
	await dialog.getByRole("button", { name: "閉じる" }).last().click();
	await expect(dialog).toBeHidden();

	dialog = await open();
	await page.keyboard.press("Escape");
	await expect(dialog).toBeHidden();

	dialog = await open();
	await page.mouse.click(2, 2);
	await expect(dialog).toBeHidden();
	await expect(rowOf(page, name)).toHaveCount(1);
	await expect(rowOf(page, "途中")).toHaveCount(0);
});

test("削除すると、氏名の入った確認が出て、一覧から消え、開き直しても出ない", async ({
	page,
}) => {
	const name = uniqueName();
	const id = await register(page, { fullName: name });
	await page.goto("/");
	await rowOf(page, name)
		.getByRole("button", { name: `${name}さんを削除` })
		.click();
	const dialog = page.getByRole("dialog", {
		name: `${name}さんを削除しますか？`,
	});
	await expect(dialog.getByRole("button", { name: "やめる" })).toBeFocused();

	await page.waitForTimeout(600);
	await dialog.getByRole("button", { name: "やめる" }).click();
	await expect(dialog).toBeHidden();
	await expect(rowOf(page, name)).toHaveCount(1);

	await rowOf(page, name)
		.getByRole("button", { name: `${name}さんを削除` })
		.click();
	await page.waitForTimeout(600);
	await dialog.getByRole("button", { name: "削除" }).click();
	await expect(dialog).toBeHidden();
	await expect(rowOf(page, name)).toHaveCount(0);
	await expect(page.getByRole("heading", { name: "家族" })).toBeFocused();

	await page.reload();
	await expect(page.getByRole("row").nth(1)).toBeVisible();
	await expect(rowOf(page, name)).toHaveCount(0);
	const response = await page.request.get("/api/people");
	expect(
		((await response.json()) as { id: string }[]).some((p) => p.id === id),
	).toBe(false);
});

test("「詳細」や「削除」を素早く2回押しても、2回目は無視され、削除も保存もされない", async ({
	page,
}) => {
	const name = uniqueName();
	await register(page, { fullName: name });
	await page.setViewportSize({ width: 390, height: 800 });
	await page.goto("/");

	await rowOf(page, name)
		.getByRole("button", { name: `${name}さんを削除` })
		.dblclick();
	await expect(
		page.getByRole("dialog", { name: `${name}さんを削除しますか？` }),
	).toBeVisible();
	await expect(rowOf(page, name)).toHaveCount(1);
	await page.keyboard.press("Escape");

	await rowOf(page, name)
		.getByRole("button", { name: `${name}さんの詳細` })
		.dblclick();
	await expect(page.getByRole("dialog", { name: "人物詳細" })).toBeVisible();
	await expect(rowOf(page, name)).toHaveCount(1);
});

test("幅320pxでも、100文字の氏名と長い日付で横にはみ出さず、すべての操作ができる", async ({
	page,
}) => {
	const name = `${Date.now()}${"あ".repeat(100 - String(Date.now()).length)}`;
	expect(name).toHaveLength(100);
	await register(page, {
		fullName: name,
		lifeStatus: "deceased",
		birthDate: { year: 1901, month: 12, day: 31 },
		deathDate: { year: 1978, month: 12, day: 31 },
	});
	await page.setViewportSize({ width: 320, height: 700 });
	await page.goto("/");
	const noOverflow = async () =>
		expect(
			await page.evaluate(
				"document.documentElement.scrollWidth <= document.documentElement.clientWidth",
			),
		).toBe(true);
	const row = rowOf(page, name);
	await expect(row).toBeVisible();
	await noOverflow();
	const detail = row.getByRole("button", { name: `${name}さんの詳細` });
	const remove = row.getByRole("button", { name: `${name}さんを削除` });
	await expect(detail).toBeInViewport({ ratio: 1 });
	await expect(remove).toBeInViewport({ ratio: 1 });

	await detail.click();
	const dialog = page.getByRole("dialog", { name: "人物詳細" });
	await page.waitForTimeout(600);
	await noOverflow();
	for (const control of [
		dialog.getByRole("button", { name: "保存" }),
		dialog.getByRole("button", { name: "閉じる" }).last(),
		dialog.getByRole("button", { name: "閉じる" }).first(),
		dialog.getByRole("textbox", { name: "没年月日の日" }),
	]) {
		await control.scrollIntoViewIfNeeded();
		await expect(control).toBeInViewport({ ratio: 1 });
	}
	await dialog.getByRole("button", { name: "保存" }).click();
	await expect(dialog).toBeHidden();

	await remove.click();
	const confirm = page.getByRole("dialog", {
		name: `${name}さんを削除しますか？`,
	});
	await page.waitForTimeout(600);
	await noOverflow();
	await expect(confirm.getByRole("button", { name: "やめる" })).toBeInViewport({
		ratio: 1,
	});
	await expect(confirm.getByRole("button", { name: "削除" })).toBeInViewport({
		ratio: 1,
	});
	await confirm.getByRole("button", { name: "削除" }).click();
	await expect(confirm).toBeHidden();
	await expect(rowOf(page, name)).toHaveCount(0);
});

test("詳細と削除の確認は、内側から外側へドラッグして離しても閉じず、外側を押すと閉じる", async ({
	page,
}) => {
	const name = uniqueName();
	await register(page, { fullName: name });
	await page.goto("/");

	await rowOf(page, name)
		.getByRole("button", { name: `${name}さんの詳細` })
		.click();
	const detail = page.getByRole("dialog", { name: "人物詳細" });
	await page.waitForTimeout(600);
	const field = detail.getByRole("textbox", { name: "氏名" });
	const box = await field.boundingBox();
	if (!box) throw new Error("氏名の欄が見つからない");
	await page.mouse.move(box.x + 5, box.y + 5);
	await page.mouse.down();
	await page.mouse.move(2, 2);
	await page.mouse.up();
	await expect(detail).toBeVisible();
	await page.mouse.click(2, 2);
	await expect(detail).toBeHidden();

	await rowOf(page, name)
		.getByRole("button", { name: `${name}さんを削除` })
		.click();
	const confirm = page.getByRole("dialog", {
		name: `${name}さんを削除しますか？`,
	});
	await page.waitForTimeout(600);
	const cancel = await confirm
		.getByRole("button", { name: "やめる" })
		.boundingBox();
	if (!cancel) throw new Error("やめるが見つからない");
	await page.mouse.move(cancel.x + 5, cancel.y + 5);
	await page.mouse.down();
	await page.mouse.move(2, 2);
	await page.mouse.up();
	await expect(confirm).toBeVisible();
	await expect(rowOf(page, name)).toHaveCount(1);
	await page.mouse.click(2, 2);
	await expect(confirm).toBeHidden();
	await expect(rowOf(page, name)).toHaveCount(1);
});

/** 要素の中の文字が、何行に分かれて出ているか */
const lineCount = (locator: Locator) =>
	locator.evaluate((element) => {
		const tops = new Set<number>();
		const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
		for (let node = walker.nextNode(); node; node = walker.nextNode()) {
			const range = document.createRange();
			range.selectNodeContents(node);
			for (const rect of range.getClientRects()) tops.add(Math.round(rect.top));
		}
		return tops.size;
	});

test("幅901pxでは、氏名が長くても、タグと見出しと生没年月日を折り返さない", async ({
	page,
}) => {
	const name = `${uniqueName()}${"a".repeat(80)}`;
	await register(page, {
		fullName: name,
		lifeStatus: "deceased",
		birthDate: { year: 1901, month: 12, day: 31 },
		deathDate: { year: 1978, month: 12, day: 31 },
	});
	await page.setViewportSize({ width: 901, height: 800 });
	await page.goto("/");
	const cells = rowOf(page, name).locator("td");
	await expect(cells.first()).toBeVisible();
	expect(await lineCount(cells.first())).toBeGreaterThan(1);
	expect(await lineCount(cells.nth(1))).toBe(1);
	expect(await lineCount(cells.nth(2))).toBe(1);
	expect(await lineCount(cells.nth(3))).toBe(1);
	for (const title of ["性別", "存命状況", "生没年月日"]) {
		expect(
			await lineCount(page.getByRole("columnheader", { name: title })),
		).toBe(1);
	}
});

test("幅900px以下では、生没年月日は「〜」の前後の空白でだけ折り返す", async ({
	page,
}) => {
	const name = uniqueName();
	await register(page, {
		fullName: name,
		lifeStatus: "deceased",
		birthDate: { year: 1901, month: 12, day: 31 },
		deathDate: { year: 1978, month: 12, day: 31 },
	});
	await page.goto("/");
	await expect(rowOf(page, name)).toBeVisible();
	for (const width of [900, 390, 320]) {
		await page.setViewportSize({ width, height: 800 });
		const breaks = await rowOf(page, name)
			.locator("td")
			.nth(3)
			.evaluate((cell) => {
				const text = cell.textContent ?? "";
				const found: string[] = [];
				let previous: number | null = null;
				let offset = 0;
				const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
				for (let node = walker.nextNode(); node; node = walker.nextNode()) {
					const length = node.textContent?.length ?? 0;
					for (let i = 0; i < length; i++) {
						const range = document.createRange();
						range.setStart(node, i);
						range.setEnd(node, i + 1);
						const rect = range.getClientRects()[0];
						if (!rect) continue;
						if (previous !== null && Math.round(rect.top) !== previous)
							found.push(`${text[offset + i - 1]}|${text[offset + i]}`);
						previous = Math.round(rect.top);
					}
					offset += length;
				}
				return found;
			});
		// 折り返してよいのは、「〜」の前後の空白の位置だけ
		for (const place of breaks) expect(place).toMatch(/^( \|.|.\| )$/);
	}
});

test("スマホの幅でも、詳細と確認をどの閉じ方で閉じても、押したボタンが選ばれる", async ({
	page,
}) => {
	const name = uniqueName();
	await register(page, { fullName: name });
	await page.setViewportSize({ width: 390, height: 800 });
	await page.goto("/");
	const detail = rowOf(page, name).getByRole("button", {
		name: `${name}さんの詳細`,
	});
	const remove = rowOf(page, name).getByRole("button", {
		name: `${name}さんを削除`,
	});
	const dialog = page.getByRole("dialog", { name: "人物詳細" });
	for (const how of ["×", "閉じる", "Esc", "外側"]) {
		await detail.click();
		await expect(
			dialog.getByRole("heading", { name: "人物詳細" }),
		).toBeFocused();
		await page.waitForTimeout(600);
		const close = dialog.getByRole("button", { name: "閉じる" });
		if (how === "×") await close.first().click();
		if (how === "閉じる") await close.last().click();
		if (how === "Esc") await page.keyboard.press("Escape");
		if (how === "外側") await page.mouse.click(2, 2);
		await expect(dialog).toBeHidden();
		await expect(detail).toBeFocused();
	}
	const confirm = page.getByRole("dialog", {
		name: `${name}さんを削除しますか？`,
	});
	for (const how of ["やめる", "Esc", "外側"]) {
		await remove.click();
		await expect(confirm.getByRole("button", { name: "やめる" })).toBeFocused();
		await page.waitForTimeout(600);
		if (how === "やめる")
			await confirm.getByRole("button", { name: "やめる" }).click();
		if (how === "Esc") await page.keyboard.press("Escape");
		if (how === "外側") await page.mouse.click(2, 2);
		await expect(confirm).toBeHidden();
		await expect(remove).toBeFocused();
	}
	// 開いた直後にEnterを押しても、「やめる」が押されて閉じるだけで、削除はされない
	await remove.click();
	await page.waitForTimeout(600);
	await page.keyboard.press("Enter");
	await expect(confirm).toBeHidden();
	await expect(rowOf(page, name)).toHaveCount(1);
});

// 失敗の応答は、ブラウザのコンソールにエラーを出すので、共通の test は使えない
plainTest(
	"幅320pxでも、入力の誤りと、保存と削除の失敗の文で、横にはみ出さず操作できる",
	async ({ page }) => {
		const name = `${uniqueName()}${"あ".repeat(60)}`.slice(0, 100);
		await register(page, {
			fullName: name,
			lifeStatus: "deceased",
			birthDate: { year: 1901, month: 12, day: 31 },
			deathDate: { year: 1978, month: 12, day: 31 },
		});
		await page.route("**/api/people/*", (route) =>
			route.request().method() === "PUT"
				? route.fulfill({ status: 500 })
				: route.continue(),
		);
		await page.setViewportSize({ width: 320, height: 640 });
		await page.goto("/");
		const noOverflow = async () =>
			expect(
				await page.evaluate(
					"document.documentElement.scrollWidth <= document.documentElement.clientWidth",
				),
			).toBe(true);
		await rowOf(page, name)
			.getByRole("button", { name: `${name}さんの詳細` })
			.click();
		const dialog = page.getByRole("dialog", { name: "人物詳細" });
		await page.waitForTimeout(600);
		await dialog.getByRole("textbox", { name: "氏名" }).fill("");
		await dialog.getByRole("textbox", { name: "生年月日の年" }).fill("");
		await dialog.getByRole("textbox", { name: "生年月日の月" }).fill("3");
		await dialog.getByRole("button", { name: "保存" }).click();
		await expect(
			dialog.getByText("入力してください", { exact: true }),
		).toBeVisible();
		await expect(dialog.getByText("年を入力してください")).toBeVisible();
		await noOverflow();
		expect(
			await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth),
		).toBe(true);
		await dialog.getByRole("textbox", { name: "氏名" }).fill(name);
		await dialog.getByRole("textbox", { name: "生年月日の年" }).fill("1901");
		await dialog.getByRole("button", { name: "保存" }).click();
		await expect(
			dialog.getByText("保存できませんでした。もう一度お試しください"),
		).toBeVisible();
		await noOverflow();
		for (const title of ["保存", "閉じる"]) {
			const control = dialog.getByRole("button", { name: title }).last();
			await control.scrollIntoViewIfNeeded();
			await expect(control).toBeInViewport({ ratio: 1 });
		}
		await dialog.getByRole("button", { name: "閉じる" }).last().click();
		await expect(dialog).toBeHidden();

		await rowOf(page, name)
			.getByRole("button", { name: `${name}さんを削除` })
			.click();
		const confirm = page.getByRole("dialog", {
			name: `${name}さんを削除しますか？`,
		});
		await page.waitForTimeout(600);
		await confirm.getByRole("button", { name: "削除" }).click();
		await expect(
			confirm.getByText("削除できませんでした。もう一度お試しください"),
		).toBeVisible();
		await noOverflow();
		for (const title of ["やめる", "削除"]) {
			await expect(confirm.getByRole("button", { name: title })).toBeInViewport(
				{
					ratio: 1,
				},
			);
		}
	},
);
