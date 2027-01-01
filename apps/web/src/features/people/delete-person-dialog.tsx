import { parseResponse } from "hono/client";
import { useEffect, useId, useRef, useState } from "react";
import { api } from "../../api.ts";
import { Modal } from "./modal.tsx";
import type { Person } from "./types.ts";

const FAILED = "削除できませんでした。もう一度お試しください";

const buttonClass =
	"h-[38px] min-w-0 flex-1 cursor-pointer whitespace-nowrap rounded-lg border px-[18px] disabled:cursor-not-allowed disabled:opacity-60";

/** 人物を削除してよいか確かめるモーダル。削除は、`status` を `deleted` にして送る */
export function DeletePersonDialog({
	person,
	reload,
	onClose,
}: {
	person: Person;
	/** 一覧を読み直し、読み終わったら成功したかどうかを返す */
	reload: () => Promise<boolean>;
	onClose: () => void;
}) {
	const titleId = useId();
	const cancel = useRef<HTMLButtonElement>(null);
	const remove = useRef<HTMLButtonElement>(null);
	const [failed, setFailed] = useState(false);
	// 送信中と、削除の後の読み直し中。どちらも操作できず、閉じられない
	const [submitting, setSubmitting] = useState(false);
	// 失敗して削除できたか分からなくなったら、閉じるときに読み直す
	const uncertain = useRef(false);
	const closing = useRef(false);

	// 開いた直後は、Enterキーでうっかり削除しないように「やめる」を選ぶ
	useEffect(() => {
		cancel.current?.focus();
	}, []);
	useEffect(() => {
		if (failed) remove.current?.focus();
	}, [failed]);

	async function submit() {
		if (submitting) return;
		setFailed(false);
		setSubmitting(true);
		const { id, ...values } = person;
		try {
			await parseResponse(
				api.people[":id"].$put({
					param: { id },
					json: { status: "deleted", ...values },
				}),
			);
		} catch {
			uncertain.current = true;
			setFailed(true);
			setSubmitting(false);
			return;
		}
		await reload();
		onClose();
	}

	async function requestClose() {
		if (submitting || closing.current) return;
		closing.current = true;
		if (uncertain.current) {
			setSubmitting(true);
			await reload();
		}
		onClose();
	}

	return (
		<Modal
			labelledBy={titleId}
			busy={submitting}
			ignoreQuickPress
			onRequestClose={requestClose}
			className="m-auto max-h-[94dvh] w-[min(440px,94%)] rounded-[18px] border-0 p-0 text-inherit backdrop:bg-backdrop"
		>
			<div className="px-[34px] pt-7 pb-6 phone:px-[18px]">
				<h2
					id={titleId}
					className="m-0 font-mincho text-xl font-semibold tracking-[.06em] text-ink [overflow-wrap:anywhere]"
				>
					{person.fullName}さんを削除しますか？
				</h2>
				{failed && (
					<p role="alert" className="mt-4 text-center text-[13px] text-danger">
						{FAILED}
					</p>
				)}
				<div className="mt-6 flex gap-3">
					<button
						ref={cancel}
						type="button"
						disabled={submitting}
						onClick={requestClose}
						className={`${buttonClass} border-field-line bg-white hover:bg-hover`}
					>
						やめる
					</button>
					<button
						ref={remove}
						type="button"
						disabled={submitting}
						onClick={submit}
						className={`${buttonClass} border-danger bg-danger text-white hover:bg-danger-hover`}
					>
						削除
					</button>
				</div>
			</div>
		</Modal>
	);
}
