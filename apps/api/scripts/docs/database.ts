import type { Db } from "db";
import { sql } from "drizzle-orm";
import { type Files, table } from "./markdown.ts";

const ruleText = (rule: string) =>
	rule
		.replace(/^PRIMARY KEY \([^)]*\)$/, "主キー")
		.replace(/^UNIQUE \([^)]*\)$/, "重複禁止")
		.replace(/^FOREIGN KEY \([^)]*\) REFERENCES /, "外部キー → ");

export async function databaseDocs(
	db: Db,
	names: Record<string, string>,
): Promise<Files> {
	const columns = await db.execute<{
		table: string;
		column: string;
		type: string;
		choices: string | null;
		nullable: string;
		default: string | null;
	}>(sql`
    select c.relname as "table", a.attname as "column",
      format_type(a.atttypid, a.atttypmod) as type,
      (select string_agg(enumlabel, ', ' order by enumsortorder) from pg_enum
        where enumtypid in (t.oid, t.typelem)) as choices,
      case when a.attnotnull then '' else '可' end as nullable,
      pg_get_expr(d.adbin, d.adrelid) as "default"
    from pg_class c
    join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
    join pg_type t on t.oid = a.atttypid
    left join pg_attrdef d on d.adrelid = c.oid and d.adnum = a.attnum
    where c.relkind = 'r' and c.relnamespace = 'public'::regnamespace
    order by c.relname, a.attnum`);
	// 1つの列だけの制約は、その列の行に書く
	const rules = await db.execute<{
		table: string;
		column: string | null;
		rule: string;
	}>(sql`
    select c.relname as "table", a.attname as "column",
      pg_get_constraintdef(r.oid) as rule
    from pg_constraint r
    join pg_class c on c.oid = r.conrelid
    left join pg_attribute a on a.attrelid = c.oid
      and cardinality(r.conkey) = 1 and a.attnum = r.conkey[1]
    where r.connamespace = 'public'::regnamespace and r.contype <> 'n'
    order by 1, array_position(array['p', 'f', 'u']::text[], r.contype::text), 3`);
	const indexes = await db.execute<{
		table: string;
		name: string;
		unique: boolean;
		definition: string;
	}>(sql`
    select c.relname as "table", i.relname as name, x.indisunique as unique,
      pg_get_indexdef(i.oid) as definition
    from pg_index x
    join pg_class i on i.oid = x.indexrelid
    join pg_class c on c.oid = x.indrelid
    where c.relnamespace = 'public'::regnamespace
      and not exists (select from pg_constraint
        where conindid = i.oid and conrelid = c.oid and contype in ('p', 'u', 'x'))
    order by 1, 2`);

	const files: Files = {};
	for (const [name, rows] of Map.groupBy(columns, (row) => row.table)) {
		const title = names[name];
		if (!title)
			throw new Error(
				`schema/index.ts の tableNames に、${name} の日本語名を書いてください`,
			);
		const ownRules = rules.filter((rule) => rule.table === name);
		const ownIndexes = indexes.filter((index) => index.table === name);
		const wide = ownRules.filter((rule) => !rule.column);
		const blocks = [
			`# ${title}`,
			table(
				["列", "型", "NULL", "既定値", "制約"],
				rows.map((row) => [
					row.column,
					row.choices ? `${row.type}（${row.choices}）` : row.type,
					row.nullable,
					row.default,
					ownRules
						.filter((rule) => rule.column === row.column)
						.map(({ rule }) => ruleText(rule))
						.join("、"),
				]),
			),
		];
		if (wide.length > 0)
			blocks.push(
				"## 複数の列にまたがる制約",
				wide.map(({ rule }) => `- \`${rule}\``).join("\n"),
			);
		blocks.push(
			"## INDEX",
			ownIndexes
				.map(
					({ name, unique, definition }) =>
						`- \`${name}\`：\`${definition.replace(/^.*? USING (btree )?/, "")}\`${unique ? "（重複禁止）" : ""}`,
				)
				.join("\n") || "なし",
		);
		files[`database/${name}.md`] = `${blocks.join("\n\n")}\n`;
	}
	return files;
}
