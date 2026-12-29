import { personInputSchema } from "contracts";
import { parseResponse } from "hono/client";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { api } from "../../api.ts";
import { fieldMessages } from "../../error-messages.ts";
import { type DateFields, DateInput, emptyDate } from "./date-input.tsx";
import { toNumber } from "./to-digits.ts";

type Sex = "male" | "female" | "unknown";
type LifeStatus = "living" | "deceased" | "unknown";

const sexChoices: { value: Sex; label: string; color: string }[] = [
	{
		value: "male",
		label: "男性",
		color:
			"has-checked:border-male has-checked:bg-male-bg has-checked:text-male",
	},
	{
		value: "female",
		label: "女性",
		color:
			"has-checked:border-female has-checked:bg-female-bg has-checked:text-female",
	},
	{
		value: "unknown",
		label: "不明",
		color:
			"has-checked:border-unknown has-checked:bg-unknown-bg has-checked:text-unknown",
	},
];
const lifeChoices: { value: LifeStatus; label: string; color: string }[] = [
	{
		value: "living",
		label: "存命",
		color:
			"has-checked:border-living has-checked:bg-living-bg has-checked:text-living",
	},
	{
		value: "deceased",
		label: "故人",
		color:
			"has-checked:border-deceased has-checked:bg-deceased-bg has-checked:text-deceased",
	},
	{
		value: "unknown",
		label: "不明",
		color:
			"has-checked:border-unknown has-checked:bg-unknown-bg has-checked:text-unknown",
	},
];

const FAILED = "登録できませんでした。もう一度お試しください";
const fieldNames = ["fullName", "birthDate", "deathDate"];

const buttonClass =
	"h-[38px] min-w-[130px] cursor-pointer whitespace-nowrap rounded-lg border px-[18px] hover:bg-hover disabled:cursor-not-allowed disabled:opacity-60 phone:min-w-0 phone:flex-1";

function toDate({ year, month, day }: DateFields) {
	const date = {
		year: toNumber(year),
		month: toNumber(month),
		day: toNumber(day),
	};
	return date.year === null && date.month === null && date.day === null
		? null
		: date;
}

function Choices<T extends string>({
	legend,
	name,
	value,
	choices,
	disabled,
	onChange,
}: {
	legend: string;
	name: string;
	value: T;
	choices: { value: T; label: string; color: string }[];
	disabled: boolean;
	onChange: (value: T) => void;
}) {
	return (
		<fieldset className="mt-5 min-w-0 border-0 p-0">
			<legend className="mb-1.5 p-0 font-semibold">
				{legend}
				<span className="ml-1 text-required" aria-hidden="true">
					*
				</span>
			</legend>
			<div className="flex flex-wrap gap-2">
				{choices.map((choice) => (
					<label
						key={choice.value}
						className={`relative flex h-[38px] cursor-pointer items-center rounded-full border border-field-line px-[18px] text-sm hover:bg-hover has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink ${choice.color}`}
					>
						<input
							type="radio"
							name={name}
							value={choice.value}
							checked={value === choice.value}
							disabled={disabled}
							className="absolute opacity-0"
							onChange={() => onChange(choice.value)}
						/>
						{choice.label}
					</label>
				))}
			</div>
		</fieldset>
	);
}

/**
 * 人物を登録するモーダル。開くたびに作り直されるので、入力は空から始まり、idも新しくなる。
 * 同じidで「登録」を押し直しても、人物は1人のまま
 */
export function AddPersonDialog({
	id,
	onClose,
	onRegistered,
}: {
	id: string;
	onClose: () => void;
	onRegistered: () => void;
}) {
	const dialog = useRef<HTMLDialogElement>(null);
	const form = useRef<HTMLFormElement>(null);
	const [fullName, setFullName] = useState("");
	const [sex, setSex] = useState<Sex>("male");
	const [lifeStatus, setLifeStatus] = useState<LifeStatus>("living");
	const [birth, setBirth] = useState(emptyDate);
	const [death, setDeath] = useState(emptyDate);
	const [errors, setErrors] = useState<Record<string, string>>({});
	const [failed, setFailed] = useState(false);
	const [submitting, setSubmitting] = useState(false);

	useEffect(() => {
		const element = dialog.current;
		if (element && !element.open) element.showModal();
	}, []);
	// 誤りのある欄に移る
	useEffect(() => {
		if (Object.keys(errors).length > 0)
			form.current
				?.querySelector<HTMLElement>('[aria-invalid="true"]')
				?.focus();
	}, [errors]);

	const deceased = lifeStatus === "deceased";

	async function submit(event: FormEvent) {
		event.preventDefault();
		if (submitting) return;
		const person = {
			fullName,
			sex,
			lifeStatus,
			birthDate: toDate(birth),
			// 故人以外のときは、入力欄に値が残っていても保存しない
			deathDate: deceased ? toDate(death) : null,
		};
		const checked = personInputSchema().safeParse(person);
		if (!checked.success) {
			setFailed(false);
			setErrors(fieldMessages(checked.error));
			return;
		}
		setErrors({});
		setFailed(false);
		setSubmitting(true);
		try {
			await parseResponse(
				api.people[":id"].$put({ param: { id }, json: person }),
			);
		} catch (error) {
			const shown = Object.fromEntries(
				Object.entries(fieldMessages(error)).filter(([name]) =>
					fieldNames.includes(name),
				),
			);
			setErrors(shown);
			// 出す入力欄がない誤りと、そのほかの失敗は、共通の文を出す
			setFailed(Object.keys(shown).length === 0);
			setSubmitting(false);
			return;
		}
		onRegistered();
	}

	return (
		<dialog
			ref={dialog}
			aria-labelledby="add-person-title"
			className="m-auto max-h-[94dvh] w-[min(580px,94%)] rounded-[18px] border-0 p-0 text-inherit backdrop:bg-backdrop"
			onCancel={(event) => {
				// Escキーは「やめる」と同じ。送信中は閉じない
				event.preventDefault();
				if (!submitting) onClose();
			}}
			onClose={(event) => {
				// ブラウザがEscキーでcancelを止めずに閉じたときも、状態をそろえる
				if (submitting) event.currentTarget.showModal();
				else onClose();
			}}
		>
			<form
				ref={form}
				noValidate
				onSubmit={submit}
				className="px-[34px] pt-7 phone:px-[18px] phone:pt-6"
			>
				<h2
					id="add-person-title"
					className="mb-[26px] text-center font-mincho text-[25px] font-semibold tracking-[.06em] text-ink"
				>
					人物追加
				</h2>
				<button
					type="button"
					aria-label="閉じる"
					disabled={submitting}
					onClick={onClose}
					className="absolute top-[18px] right-5 size-10 cursor-pointer rounded-lg border-0 bg-transparent p-0 text-2xl leading-none hover:bg-hover disabled:cursor-not-allowed disabled:opacity-60"
				>
					×
				</button>
				<label className="block">
					<span className="mb-1.5 block font-semibold">
						氏名
						<span className="ml-1 text-required" aria-hidden="true">
							*
						</span>
					</span>
					<input
						name="fullName"
						value={fullName}
						autoComplete="off"
						aria-invalid={!!errors.fullName}
						aria-describedby="full-name-note"
						onChange={(event) => setFullName(event.target.value)}
						className="h-[38px] w-full max-w-[248px] rounded-lg border border-field-line bg-white px-3.5 aria-invalid:border-danger"
					/>
				</label>
				<p
					id="full-name-note"
					className="mt-[7px] text-[13px] text-danger empty:hidden"
				>
					{errors.fullName}
				</p>
				<Choices
					legend="性別"
					name="sex"
					value={sex}
					choices={sexChoices}
					disabled={submitting}
					onChange={setSex}
				/>
				<Choices
					legend="存命状況"
					name="lifeStatus"
					value={lifeStatus}
					choices={lifeChoices}
					disabled={submitting}
					onChange={setLifeStatus}
				/>
				<div className="grid grid-cols-2 gap-4 phone:block">
					<fieldset className="mt-5 min-w-0 border-0 p-0" disabled={submitting}>
						<legend className="mb-1.5 p-0 font-semibold">生年月日</legend>
						<DateInput
							name="生年月日"
							value={birth}
							disabled={submitting}
							error={errors.birthDate}
							onChange={setBirth}
						/>
					</fieldset>
					<fieldset
						className="mt-5 min-w-0 border-0 p-0"
						disabled={submitting || !deceased}
					>
						<legend className="mb-1.5 p-0 font-semibold">没年月日</legend>
						<DateInput
							name="没年月日"
							value={death}
							disabled={submitting || !deceased}
							error={deceased ? errors.deathDate : undefined}
							onChange={setDeath}
						/>
					</fieldset>
				</div>
				<div className="sticky bottom-0 mt-7 border-t border-line bg-white pt-[18px] pb-6">
					{failed && (
						<p role="alert" className="mb-3 text-[13px] text-danger">
							{FAILED}
						</p>
					)}
					<div className="flex justify-end gap-3">
						<button
							type="button"
							disabled={submitting}
							onClick={onClose}
							className={`${buttonClass} border-field-line bg-white`}
						>
							やめる
						</button>
						<button
							type="submit"
							disabled={submitting}
							className={`${buttonClass} border-ink bg-ink text-white hover:bg-ink-hover`}
						>
							登録
						</button>
					</div>
				</div>
			</form>
		</dialog>
	);
}
