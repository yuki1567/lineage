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
					name: "dom",
					include: ["apps/web/src/**/*.test.tsx"],
					environment: "happy-dom",
					setupFiles: "apps/web/vitest.setup.ts",
				},
			},
		],
	},
});
