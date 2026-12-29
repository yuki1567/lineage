import { expect, test } from "vitest";
import { toDigits, toNumber } from "../to-digits.ts";

test.each([
	["半角の数字はそのまま", "1901", 4, "1901"],
	["全角の数字は半角にする", "１９０１", 4, "1901"],
	["数字でない文字は取り除く", "1a9-0 1年", 4, "1901"],
	["桁数で切る", "190112", 4, "1901"],
	["月と日は2桁まで", "０４５", 2, "04"],
	["数字がなければ空", "abc", 2, ""],
])("%s", (_, text, max, expected) => {
	expect(toDigits(text, max)).toBe(expected);
});

test.each([
	["", null],
	["04", 4],
	["0", 0],
	["1901", 1901],
])("%j は %j にする", (digits, expected) => {
	expect(toNumber(digits)).toBe(expected);
});
