import { useState } from "react";
import { toDigits } from "./to-digits.ts";

export type DateFields = { year: string; month: string; day: string };
export const emptyDate: DateFields = { year: "", month: "", day: "" };

const inputClass =
	"h-[38px] w-full min-w-0 flex-1 rounded-lg border border-field-line bg-white px-2 text-right aria-invalid:border-danger disabled:cursor-not-allowed disabled:bg-disabled";

function DigitInput({
	label,
	value,
	maxLength,
	disabled,
	invalid,
	className,
	onChange,
}: {
	label: string;
	value: string;
	maxLength: number;
	disabled: boolean;
	invalid: boolean;
	className?: string | undefined;
	onChange: (value: string) => void;
}) {
	// 日本語入力の変換中は直さず、確定してから直す
	const [composing, setComposing] = useState(false);
	return (
		<input
			inputMode="numeric"
			autoComplete="off"
			aria-label={label}
			aria-invalid={invalid}
			disabled={disabled}
			value={value}
			className={`${inputClass} ${className ?? ""}`}
			onChange={(event) =>
				onChange(
					composing
						? event.target.value
						: toDigits(event.target.value, maxLength),
				)
			}
			onCompositionStart={() => setComposing(true)}
			onCompositionEnd={(event) => {
				setComposing(false);
				onChange(toDigits(event.currentTarget.value, maxLength));
			}}
		/>
	);
}

/** 「年 月 日」の入力欄。`name` は「生年月日」のように、読み上げに使う */
export function DateInput({
	name,
	value,
	disabled,
	error,
	onChange,
}: {
	name: string;
	value: DateFields;
	disabled: boolean;
	error: string | undefined;
	onChange: (value: DateFields) => void;
}) {
	const part = (
		key: keyof DateFields,
		unit: string,
		maxLength: number,
		className?: string,
	) => (
		<>
			<DigitInput
				label={`${name}の${unit}`}
				value={value[key]}
				maxLength={maxLength}
				disabled={disabled}
				invalid={!!error}
				className={className}
				onChange={(digits) => onChange({ ...value, [key]: digits })}
			/>
			{unit}
		</>
	);
	return (
		<>
			<div className="flex items-center gap-1.5 text-sm">
				{part("year", "年", 4, "flex-[1.6]")}
				{part("month", "月", 2)}
				{part("day", "日", 2)}
			</div>
			<p className="mt-[7px] text-[13px] text-danger empty:hidden">{error}</p>
		</>
	);
}
