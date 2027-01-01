import { IdCard, Trash2 } from "lucide-react";
import { lifeDates } from "./life-dates.ts";
import type { Person } from "./types.ts";

const sexTags = {
	male: { label: "男性", color: "bg-male-bg text-male" },
	female: { label: "女性", color: "bg-female-bg text-female" },
	unknown: { label: "不明", color: "bg-unknown-bg text-unknown" },
} as const;
const lifeTags = {
	living: { label: "存命", color: "bg-living-bg text-living" },
	deceased: { label: "故人", color: "bg-deceased-bg text-deceased" },
	unknown: { label: "不明", color: "bg-unknown-bg text-unknown" },
} as const;

function Tag({ label, color }: { label: string; color: string }) {
	return (
		<span
			className={`inline-block whitespace-nowrap rounded-full px-3 py-px text-[13px] ${color}`}
		>
			{label}
		</span>
	);
}

function LifeDates({ person }: { person: Person }) {
	const dates = lifeDates(person);
	if (!dates) return <span className="text-sub">—</span>;
	const unknown = (text: string) =>
		text === "不明" ? <span className="text-sub">{text}</span> : text;
	return (
		<span>
			{unknown(dates.from)} <span className="text-sub">〜</span>
			{dates.to && <> {unknown(dates.to)}</>}
		</span>
	);
}

const cell =
	"h-14 border-b border-line px-4 py-2 tabular-nums narrow:block narrow:h-auto narrow:border-0 narrow:p-0";

const operation =
	"inline-flex h-8 cursor-pointer items-center justify-center whitespace-nowrap rounded-lg border border-field-line bg-white px-3.5 text-[13px] hover:bg-hover narrow:size-11 narrow:border-transparent narrow:p-0";

export function PeopleTable({
	people,
	onDetail,
	onDelete,
}: {
	people: Person[];
	onDetail: (person: Person, button: HTMLButtonElement) => void;
	onDelete: (person: Person, button: HTMLButtonElement) => void;
}) {
	return (
		<table className="w-full border-collapse narrow:block">
			<thead className="narrow:hidden">
				<tr>
					{["氏名", "性別", "存命状況", "生没年月日"].map((title, index) => (
						<th
							key={title}
							className={`border-y border-line px-4 py-2 text-left text-[13px] whitespace-nowrap font-normal text-sub ${index === 0 ? "pl-[70px]" : ""}`}
						>
							{title}
						</th>
					))}
					<th className="w-[1%] border-y border-line px-4 py-2">
						<span className="sr-only">操作</span>
					</th>
				</tr>
			</thead>
			<tbody className="narrow:block narrow:border-t narrow:border-line">
				{people.map((person) => (
					<tr
						key={person.id}
						className="narrow:relative narrow:block narrow:border-b narrow:border-line narrow:py-3 narrow:pr-[92px]"
					>
						<td
							className={`${cell} font-mincho text-[17px] tracking-[.06em] [overflow-wrap:anywhere]`}
						>
							<span className="flex items-center gap-4">
								<i
									aria-hidden="true"
									className="grid size-[38px] flex-none place-items-center rounded-full bg-tint text-ink"
								>
									<svg
										viewBox="0 0 24 24"
										aria-hidden="true"
										className="size-[22px] fill-current"
									>
										<circle cx="12" cy="8" r="4" />
										<path d="M4 20c0-4 3.6-6 8-6s8 2 8 6z" />
									</svg>
								</i>
								{person.fullName}
							</span>
						</td>
						<td className={`${cell} narrow:hidden`}>
							<Tag {...sexTags[person.sex]} />
						</td>
						<td className={`${cell} narrow:hidden`}>
							<Tag {...lifeTags[person.lifeStatus]} />
						</td>
						<td
							className={`${cell} whitespace-nowrap narrow:pt-1 narrow:pl-[54px] narrow:text-[13px] narrow:whitespace-normal narrow:[word-break:keep-all]`}
						>
							<LifeDates person={person} />
						</td>
						<td
							className={`${cell} narrow:absolute narrow:top-1/2 narrow:right-0 narrow:w-auto narrow:-translate-y-1/2`}
						>
							<span className="flex justify-end gap-2 narrow:gap-0">
								<button
									type="button"
									aria-label={`${person.fullName}さんの詳細`}
									className={operation}
									onClick={(event) => onDetail(person, event.currentTarget)}
								>
									<IdCard className="hidden size-5 narrow:block" />
									<span className="narrow:hidden">詳細</span>
								</button>
								<button
									type="button"
									aria-label={`${person.fullName}さんを削除`}
									className={`${operation} text-danger`}
									onClick={(event) => onDelete(person, event.currentTarget)}
								>
									<Trash2 className="hidden size-5 narrow:block" />
									<span className="narrow:hidden">削除</span>
								</button>
							</span>
						</td>
					</tr>
				))}
			</tbody>
		</table>
	);
}
