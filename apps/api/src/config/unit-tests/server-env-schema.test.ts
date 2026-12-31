import { expect, test } from "vitest";
import names from "../../../../../env.json" with { type: "json" };
import { serverEnvSchema } from "../server-env-schema.ts";

test("env.json の変数は、すべて検証の対象になっている", () => {
	expect(Object.keys(serverEnvSchema.shape)).toEqual(
		expect.arrayContaining(names.api),
	);
});
