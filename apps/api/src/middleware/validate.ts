import { type ErrorCode, toFieldErrors } from "contracts";
import type { ValidationTargets } from "hono";
import { validator } from "hono-openapi";
import type { z } from "zod";

export const validate = <
	Target extends keyof ValidationTargets,
	Schema extends z.ZodType,
>(
	target: Target,
	schema: Schema,
) =>
	validator(target, schema, (result, c) => {
		if (!result.success)
			return c.json(
				{
					code: "invalid_input" satisfies ErrorCode,
					fields: toFieldErrors(result.error),
				},
				400,
			);
	});
