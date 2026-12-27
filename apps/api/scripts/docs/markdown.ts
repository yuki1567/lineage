/** docs/ からの相対パスと、その中身 */
export type Files = Record<string, string>;

const cell = (value: string | null | undefined) =>
	(value ?? "").replaceAll("|", "\\|").replaceAll("\n", " ");

export const table = (head: string[], rows: (string | null | undefined)[][]) =>
	[head, head.map(() => "---"), ...rows]
		.map((row) => `| ${row.map(cell).join(" | ")} |`)
		.join("\n");
