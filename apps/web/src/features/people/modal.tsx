import {
	type MouseEvent,
	type PointerEvent,
	type ReactNode,
	type SyntheticEvent,
	useEffect,
	useRef,
} from "react";

/** 開いてからこの間（ミリ秒）のマウスやタッチの操作は、2回目の押下として無視する */
const IGNORE_MS = 500;

/** モーダルの外側（背景）かどうか */
function isOutside(
	event: MouseEvent<HTMLDialogElement> | PointerEvent<HTMLDialogElement>,
) {
	if (event.target !== event.currentTarget) return false;
	const rect = event.currentTarget.getBoundingClientRect();
	return (
		event.clientX < rect.left ||
		event.clientX > rect.right ||
		event.clientY < rect.top ||
		event.clientY > rect.bottom
	);
}

/**
 * 開くと同時に `showModal` するモーダル。Escキーと外側の押下は `onRequestClose` に渡す。
 * `busy` の間は閉じない。`ignoreQuickPress` のときは、開いた直後のマウスやタッチの操作を、
 * 中でも外側でも無視する（「詳細」や「削除」を素早く2回押すと、2回目が確認の「削除」などに当たるため）
 */
export function Modal({
	labelledBy,
	className,
	busy,
	ignoreQuickPress = false,
	onRequestClose,
	children,
}: {
	labelledBy: string;
	className: string;
	busy: boolean;
	ignoreQuickPress?: boolean;
	onRequestClose: () => void;
	children: ReactNode;
}) {
	const dialog = useRef<HTMLDialogElement>(null);
	// 入力欄から外側へドラッグして離したときに閉じないよう、押した場所を覚える
	const pressedOutside = useRef(false);
	const openedAt = useRef(Date.now());

	useEffect(() => {
		const element = dialog.current;
		if (element && !element.open) element.showModal();
	}, []);

	/** 開いた直後の操作なら、ほかの処理に渡さない。キーボードの操作（detail が 0）は対象にしない */
	function ignore(event: SyntheticEvent & { detail?: number }) {
		if (
			!ignoreQuickPress ||
			Date.now() - openedAt.current >= IGNORE_MS ||
			event.detail === 0
		)
			return;
		event.stopPropagation();
		event.preventDefault();
	}

	return (
		// biome-ignore lint/a11y/useKeyWithClickEvents: 外側を押すのはマウスだけの近道で、キーボードではEscキーで閉じる
		<dialog
			ref={dialog}
			aria-labelledby={labelledBy}
			className={className}
			onPointerDownCapture={ignore}
			onMouseDownCapture={ignore}
			onClickCapture={ignore}
			onCancel={(event) => {
				// Escキーは「やめる」と同じ。閉じられないときは閉じない
				event.preventDefault();
				if (!busy) onRequestClose();
			}}
			onPointerDown={(event) => {
				pressedOutside.current = isOutside(event);
			}}
			onClick={(event) => {
				// 押したのも離したのも外側のときだけ、「やめる」と同じ動きにする
				if (pressedOutside.current && isOutside(event) && !busy)
					onRequestClose();
				pressedOutside.current = false;
			}}
			onClose={(event) => {
				// ブラウザがEscキーでcancelを止めずに閉じたときも、状態をそろえる
				if (busy) event.currentTarget.showModal();
				else onRequestClose();
			}}
		>
			{children}
		</dialog>
	);
}
