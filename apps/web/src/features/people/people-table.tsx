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
			className={`inline-block rounded-full px-3 py-px text-[13px] ${color}`}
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
	"h-14 border-b border-line px-4 py-2 tabular-nums phone:block phone:h-auto phone:border-0 phone:p-0";

export function PeopleTable({ people }: { people: Person[] }) {
	return (
		<table className="w-full border-collapse phone:block">
			<thead className="phone:hidden">
				<tr>
					{["氏名", "性別", "存命状況", "生没年月日"].map((title, index) => (
						<th
							key={title}
							className={`border-y border-line px-4 py-2 text-left text-[13px] font-normal text-sub ${index === 0 ? "pl-[70px]" : ""}`}
						>
							{title}
						</th>
					))}
				</tr>
			</thead>
			<tbody className="phone:block phone:border-t phone:border-line">
				{people.map((person) => (
					<tr
						key={person.id}
						className="phone:block phone:border-b phone:border-line phone:py-3"
					>
						<td className={`${cell} font-mincho text-[17px] tracking-[.06em]`}>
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
						<td className={`${cell} phone:hidden`}>
							<Tag {...sexTags[person.sex]} />
						</td>
						<td className={`${cell} phone:hidden`}>
							<Tag {...lifeTags[person.lifeStatus]} />
						</td>
						<td
							className={`${cell} phone:pt-1 phone:pl-[54px] phone:text-[13px]`}
						>
							<LifeDates person={person} />
						</td>
					</tr>
				))}
			</tbody>
		</table>
	);
}
