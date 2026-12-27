import { z } from "zod";

export const errorCodeSchema = z.enum([
	"invalid_input",
	"not_found",
	"internal_error",
]);
export type ErrorCode = z.infer<typeof errorCodeSchema>;

export const errorSchema = z.object({ code: errorCodeSchema });

/** 入力の誤り1つ分。Zodの結果から、画面で文を作るのに要る項目だけを残す */
export const fieldErrorSchema = z
	.object({
		path: z.array(z.union([z.string(), z.number()])),
		code: z.string(),
		origin: z.string().optional(),
		format: z.string().optional(),
		minimum: z.number().optional().catch(undefined),
		maximum: z.number().optional().catch(undefined),
		inclusive: z.boolean().optional(),
	})
	.meta({ id: "FieldError" });
export type FieldError = z.infer<typeof fieldErrorSchema>;

export const toFieldErrors = (issues: unknown) =>
	z.array(fieldErrorSchema).parse(issues);

export const inputErrorSchema = z.object({
	code: z.literal("invalid_input"),
	fields: z.array(fieldErrorSchema).optional(),
});
