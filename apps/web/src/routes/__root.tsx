import { createRootRoute, HeadContent, Scripts } from "@tanstack/react-router";
import type { ReactNode } from "react";
import styles from "../styles.css?url";

export const Route = createRootRoute({
	head: () => ({
		meta: [
			{ charSet: "utf-8" },
			{ name: "viewport", content: "width=device-width, initial-scale=1.0" },
			{ title: "家系図" },
		],
		links: [{ rel: "stylesheet", href: styles }],
	}),
	shellComponent: Document,
});

function Document({ children }: { children: ReactNode }) {
	return (
		<html lang="ja">
			<head>
				<HeadContent />
			</head>
			<body className="m-0 bg-white font-sans text-[15px] leading-[1.6] text-text">
				{children}
				<Scripts />
			</body>
		</html>
	);
}
