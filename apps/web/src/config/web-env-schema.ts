import { z } from "zod";

export const webEnvSchema = z.object({
	API_URL: z.url({ protocol: /^https?$/ }),
	PORT: z.coerce.number().int().min(1).max(65535).default(3000),
});
