import { databaseEnvSchema } from "db";
import { z } from "zod";

export const serverEnvSchema = databaseEnvSchema.extend({
	// SPAのとき、APIと一緒に配る画面の場所
	WEB_DIR: z.string().optional(),
	PORT: z.coerce.number().int().min(1).max(65535).default(3000),
});
