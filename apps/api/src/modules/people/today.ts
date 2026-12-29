/** 日本時間の今日。未来の日付かどうかは、サーバーの設定によらず日本時間で決める */
export function tokyoToday() {
	const parts = new Intl.DateTimeFormat("en-US", {
		timeZone: "Asia/Tokyo",
		year: "numeric",
		month: "numeric",
		day: "numeric",
	}).formatToParts(new Date());
	const part = (type: string) =>
		Number(parts.find((p) => p.type === type)?.value);
	return { year: part("year"), month: part("month"), day: part("day") };
}
