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
