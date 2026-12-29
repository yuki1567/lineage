import type { Page } from "@playwright/test";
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

test("幅700px以下では氏名と生没年月日だけを出し、701pxでは性別と存命状況も出す", async ({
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
	await page.setViewportSize({ width: 701, height: 800 });
	await expect(page.getByRole("columnheader", { name: "性別" })).toBeVisible();
	await expect(row.getByText("男性")).toBeVisible();
	await expect(row.getByText("存命", { exact: true })).toBeVisible();

	await page.setViewportSize({ width: 700, height: 800 });
	await expect(page.getByRole("columnheader", { name: "性別" })).toBeHidden();
	await expect(row.getByText("男性")).toBeHidden();
	await expect(row.getByText("存命", { exact: true })).toBeHidden();
	await expect(row.getByText(name)).toBeVisible();
	await expect(row.getByText("1955年 〜")).toBeVisible();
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
