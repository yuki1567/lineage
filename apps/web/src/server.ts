import handler, { createServerEntry } from "@tanstack/react-start/server-entry";

const ALLOWED_HEADERS = [
	"accept",
	"accept-language",
	"content-type",
	"host",
	"origin",
	"sec-fetch-site",
	"x-tsr-serverfn",
	"x-tss_shell",
] as const;

export default createServerEntry({
	fetch(request, options) {
		const headers = new Headers();
		for (const name of ALLOWED_HEADERS) {
			const value = request.headers.get(name);
			if (value !== null) headers.set(name, value);
		}
		const { url, method, body, signal } = request;
		return handler.fetch(
			new Request(url, {
				method,
				headers,
				body,
				signal,
				...{ duplex: "half" },
			}),
			options,
		);
	},
});
