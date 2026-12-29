/** 全角の数字を半角に直し、数字でない文字を取り除いて、桁数で切る */
export function toDigits(text: string, maxLength: number) {
	return text
		.replace(/[０-９]/g, (digit) =>
			String.fromCharCode(digit.charCodeAt(0) - 0xfee0),
		)
		.replace(/[^0-9]/g, "")
		.slice(0, maxLength);
}

/** 空の欄は null。「04」は4にする */
export const toNumber = (digits: string) =>
	digits === "" ? null : Number(digits);
