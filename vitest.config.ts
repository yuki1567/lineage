import { defineConfig } from "vitest/config";

export default defineConfig({
	test: {
		projects: [
			{
				test: {
					name: "node",
					include: [
						"{apps,packages}/*/{src,scripts}/**/*.test.ts",
						"scripts/**/*.test.mts",
					],
				},
			},
			{
				test: {
					name: "screen",
					include: ["apps/web/src/integration-tests/**/*.test.tsx"],
					environment: "happy-dom",
					setupFiles: "apps/web/src/integration-tests/setup.ts",
					// Vitestでは api.ts のサーバー側の処理が動くので、接続先が要る
					env: { API_URL: "http://api.test" },
				},
			},
		],
	},
});
