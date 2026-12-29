import type { Person, PersonDate } from "./types.ts";

export function formatDate(date: PersonDate) {
	if (!date || date.year === null) return null;
	const { year, month, day } = date;
	if (month === null) return `${year}年`;
	if (day === null) return `${year}年${month}月`;
	return `${year}年${month}月${day}日`;
}

/**
 * 生没年月日を、「〜」の左右に分けて返す。どちらの日付もなければ null。
 * 片方だけのときは、ないほうを「不明」にする。ただし存命のときは、右側を空ける
 */
export function lifeDates(person: Person) {
	const birth = formatDate(person.birthDate);
	const death = formatDate(person.deathDate);
	if (!birth && !death) return null;
	return {
		from: birth ?? "不明",
		to: death ?? (person.lifeStatus === "living" ? "" : "不明"),
	};
}

/** 「1901年 〜 1978年4月」のように、1つの文で表す。どちらの日付もなければ「—」 */
export function lifeDatesText(person: Person) {
	const dates = lifeDates(person);
	if (!dates) return "—";
	return dates.to ? `${dates.from} 〜 ${dates.to}` : `${dates.from} 〜`;
}
