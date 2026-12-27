import { expect, test } from "./test.ts";

test("トップページが開く", async ({ page }) => {
	await page.goto("/");
	await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});
