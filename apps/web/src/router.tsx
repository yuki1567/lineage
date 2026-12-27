import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen.ts";

export function getRouter() {
	return createRouter({
		routeTree,
		defaultErrorComponent: () => (
			<p>表示できませんでした。時間をおいて、もう一度お試しください</p>
		),
	});
}
