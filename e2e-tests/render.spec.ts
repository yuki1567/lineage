import { expect, test } from "./test.ts";

// 機能が変わっても使えるように、存在しないページで確かめる
test("SSRのときだけ、サーバーが中身の入ったHTMLを返す", async ({ request }, {
	project,
}) => {
	const html = await (await request.get("/no-such-page")).text();
	expect(html.includes("ページが見つかりません")).toBe(project.name !== "spa");
});

test("存在しないURLを開くと、ページがないことが表示される", async ({ page }, {
	project,
}) => {
	const response = await page.goto("/no-such-page");
	// SPAは、どのURLにも同じ静的ファイルを返す
	expect(response?.status()).toBe(project.name === "spa" ? 200 : 404);
	await expect(page.getByText("ページが見つかりません")).toBeVisible();
});
