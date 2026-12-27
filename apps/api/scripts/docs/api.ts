import type { Hono } from "hono";
import { generateSpecs } from "hono-openapi";
import { type Files, table } from "./markdown.ts";

type Schema = {
	$ref?: string;
	type?: string;
	format?: string;
	description?: string;
	enum?: unknown[];
	const?: unknown;
	anyOf?: Schema[];
	oneOf?: Schema[];
	items?: Schema;
	properties?: Record<string, Schema>;
	required?: string[];
	additionalProperties?: Schema | boolean;
	[key: string]: unknown;
};
type Schemas = Record<string, Schema>;

function typeText(schema: Schema): string {
	if (schema.$ref) return schema.$ref.split("/").at(-1) ?? schema.$ref;
	if (schema.enum) return schema.enum.map((v) => JSON.stringify(v)).join(" | ");
	if ("const" in schema) return JSON.stringify(schema.const);
	const choices = schema.anyOf ?? schema.oneOf;
	if (choices) return choices.map(typeText).join(" | ");
	if (schema.items) {
		const item = typeText(schema.items);
		return item.includes(" | ") ? `(${item})[]` : `${item}[]`;
	}
	if (schema.properties) {
		const fields = Object.entries(schema.properties).map(
			([name, field]) =>
				`${name}${schema.required?.includes(name) ? "" : "?"}: ${typeText(field)}`,
		);
		return `{ ${fields.join("; ")} }`;
	}
	if (typeof schema.additionalProperties === "object")
		return `Record<string, ${typeText(schema.additionalProperties)}>`;
	return schema.format ?? schema.type ?? JSON.stringify(schema);
}

function range(min: unknown, max: unknown, unit: string) {
	if (min !== undefined && max !== undefined)
		return min === max ? `${min}${unit}` : `${min}〜${max}${unit}`;
	if (min !== undefined) return `${min}${unit}以上`;
	if (max !== undefined) return `${max}${unit}以下`;
	return "";
}

function limits(schema: Schema): string {
	// 整数の型には、JSで扱える上限と下限が必ず付く
	const number = (key: string) =>
		Math.abs(Number(schema[key])) === Number.MAX_SAFE_INTEGER
			? undefined
			: schema[key];
	const each = schema.items ? limits(schema.items) : "";
	return [
		range(schema.minLength, schema.maxLength, "文字"),
		range(number("minimum"), number("maximum"), ""),
		"exclusiveMinimum" in schema && `${schema.exclusiveMinimum}より大きい`,
		"exclusiveMaximum" in schema && `${schema.exclusiveMaximum}より小さい`,
		"multipleOf" in schema && `${schema.multipleOf}の倍数`,
		range(schema.minItems, schema.maxItems, "件"),
		each && `1件ごとに${each}`,
		schema.pattern && !schema.format && `正規表現 ${schema.pattern}`,
		"default" in schema && `省略時は ${JSON.stringify(schema.default)}`,
		...(schema.anyOf ?? []).map(limits),
	]
		.filter(Boolean)
		.join("、");
}

/** 入れ子の項目も `user.name`、`items[].id` の形で1行ずつにする */
function fieldRows(
	schema: Schema,
	schemas: Schemas,
	prefix = "",
	seen: string[] = [],
): { name: string; required: boolean; field: Schema }[] {
	const name = schema.$ref && typeText(schema);
	if (name) {
		const target = schemas[name];
		return !target || seen.includes(name)
			? []
			: fieldRows(target, schemas, prefix, [...seen, name]);
	}
	if (schema.items)
		return fieldRows(schema.items, schemas, `${prefix}[]`, seen);
	const dot = prefix && `${prefix}.`;
	return Object.entries(schema.properties ?? {}).flatMap(([key, field]) => [
		{
			name: `${dot}${key}`,
			required: schema.required?.includes(key) ?? false,
			field,
		},
		...fieldRows(field, schemas, `${dot}${key}`, seen),
	]);
}

function fieldTable(schema: Schema, schemas: Schemas, withLimits: boolean) {
	const rows = fieldRows(schema, schemas);
	if (rows.length === 0) return `\`${typeText(schema)}\``;
	const isNested = (name: string) =>
		rows.some(
			(row) =>
				row.name.startsWith(`${name}.`) || row.name.startsWith(`${name}[`),
		);
	return table(
		["項目", "型", "必須", ...(withLimits ? ["バリデーション"] : []), "説明"],
		rows.map(({ name, required, field }) => [
			name,
			isNested(name) ? (field.items ? "object[]" : "object") : typeText(field),
			required ? "○" : "",
			...(withLimits ? [limits(field)] : []),
			field.description,
		]),
	);
}

const bodySchemas = (content: Record<string, { schema?: unknown }> = {}) =>
	Object.values(content).map(({ schema }) => schema as Schema);

export async function apiDocs(app: Hono): Promise<Files> {
	const { paths = {}, components } = await generateSpecs(app);
	const schemas = (components?.schemas ?? {}) as Schemas;
	const groups = Map.groupBy(
		Object.entries(paths),
		([path]) => path.replace(/^\/api\//, "/").split("/")[1] || "root",
	);
	const files: Files = {};

	for (const [group, items] of groups) {
		const blocks: string[] = [];
		for (const [path, item] of items) {
			for (const method of ["get", "post", "put", "patch", "delete"] as const) {
				const operation = item?.[method];
				if (!operation) continue;
				const endpoint = `${method.toUpperCase()} ${path}`;
				if (!operation.summary)
					throw new Error(
						`${endpoint} の summary に、APIの名前を書いてください`,
					);
				blocks.push(`## ${operation.summary}`, `\`${endpoint}\``);
				if (operation.description) blocks.push(operation.description);

				const request: string[] = [];
				const parameters = (operation.parameters ?? []).flatMap((p) =>
					"$ref" in p ? [] : [p],
				);
				for (const [place, list] of Map.groupBy(parameters, (p) => p.in)) {
					const schema: Schema = {
						properties: Object.fromEntries(
							list.map(({ name, schema, description }) => [
								name,
								{ ...(schema as Schema), ...(description && { description }) },
							]),
						),
						required: list.filter((p) => p.required).map((p) => p.name),
					};
					request.push(place, fieldTable(schema, schemas, true));
				}
				if (operation.requestBody && "content" in operation.requestBody) {
					for (const schema of bodySchemas(operation.requestBody.content))
						request.push("body", fieldTable(schema, schemas, true));
				}
				blocks.push("### リクエスト", ...(request.length ? request : ["なし"]));

				blocks.push("### レスポンス");
				const errors: string[][] = [];
				for (const [status, response] of Object.entries(
					operation.responses ?? {},
				)) {
					if ("$ref" in response) continue;
					// 書き忘れると、実際に返す形と違う既定の説明が入る
					if (response.description === "Validation Error")
						throw new Error(
							`${endpoint} の responses に、入力の誤り（400）を書いてください`,
						);
					const bodies = bodySchemas(response.content);
					if (Number(status) < 400) {
						blocks.push(
							`${status}：${response.description}`,
							...bodies.map((schema) => fieldTable(schema, schemas, false)),
						);
					} else {
						const text = bodies.map((schema) => `\`${typeText(schema)}\``);
						errors.push([status, response.description, text.join(" ")]);
					}
				}
				blocks.push(
					"### エラー",
					errors.length
						? table(["ステータス", "条件", "内容"], errors)
						: "なし",
				);
			}
		}
		files[`api/${group}.md`] = `${blocks.join("\n\n")}\n`;
	}
	return files;
}
