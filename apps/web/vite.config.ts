import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import { loadEnv } from "utils/load-env";
import { defineConfig } from "vite";
import { z } from "zod";
import { webEnvSchema } from "./src/config/web-env-schema.ts";

const env = loadEnv(
	z.object({
		WEB_SPA: z.enum(["true", "false"]).default("true"),
		WEB_CACHE_DIR: z.string().default("node_modules/.vite"),
	}),
);

const devProxy = () => ({
	proxy: { "/api": loadEnv(webEnvSchema).API_URL },
});

export default defineConfig(({ command, isPreview }) => ({
	cacheDir: env.WEB_CACHE_DIR,
	// tanstackStartをreactより前に置かないと、ルートの生成が失敗する
	plugins: [
		tanstackStart({ spa: { enabled: env.WEB_SPA === "true" } }),
		react(),
		tailwindcss(),
	],
	...(command === "build" && { ssr: { noExternal: true } }),
	server: {
		host: true,
		strictPort: true,
		// SPAのビルドは、途中でプレビューも動かす
		...(command === "serve" && !isPreview && devProxy()),
	},
}));
