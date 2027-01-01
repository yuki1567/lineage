import { type ReactNode, useEffect, useRef, useState } from "react";
import { PersonDialog } from "./add-person-dialog.tsx";
import { DeletePersonDialog } from "./delete-person-dialog.tsx";
import { PeopleTable } from "./people-table.tsx";
import type { Person } from "./types.ts";
import { usePeople } from "./use-people.ts";

/** 開いているモーダル。詳細と削除は、閉じた後に戻すボタンも持つ */
type Opened =
	| { kind: "add"; id: string }
	| { kind: "detail"; person: Person; button: HTMLButtonElement }
	| { kind: "delete"; person: Person; button: HTMLButtonElement };

const button =
	"h-[38px] cursor-pointer whitespace-nowrap rounded-lg border px-[18px] phone:px-3.5";
const mainButton = `${button} border-ink bg-ink text-white hover:bg-ink-hover`;

function Panel({ children }: { children: ReactNode }) {
	return (
		<div className="border-y border-line px-4 py-[88px] text-center">
			{children}
		</div>
	);
}

const panelTitle =
	"m-0 font-mincho text-[22px] font-semibold tracking-[.06em] text-ink";
const panelText = "mt-2.5 mb-[26px] text-sm text-sub";

export function PeoplePage() {
	const { state, reload } = usePeople();
	const [opened, setOpened] = useState<Opened | null>(null);
	const open = () => setOpened({ kind: "add", id: crypto.randomUUID() });
	const heading = useRef<HTMLHeadingElement>(null);
	// 閉じた後に選ぶボタン。なくなっていれば、見出し「家族」を選ぶ
	const returnTo = useRef<HTMLButtonElement | null>(null);
	function close() {
		if (opened && opened.kind !== "add") returnTo.current = opened.button;
		setOpened(null);
	}
	useEffect(() => {
		if (opened !== null || !returnTo.current) return;
		const button = returnTo.current;
		returnTo.current = null;
		(button.isConnected ? button : heading.current)?.focus();
	}, [opened]);
	const isEmpty = state.status === "loaded" && state.people.length === 0;

	return (
		<>
			<header className="flex h-[78px] items-center gap-[60px] border-t-[3px] border-b border-t-ink border-b-line px-[6%] phone:gap-[30px]">
				<div className="font-mincho text-[23px] font-semibold tracking-[.06em] text-ink">
					家系図
				</div>
				<span className="border-b-[3px] border-ink font-semibold leading-[71px] text-ink">
					家族
				</span>
			</header>
			<main className="mx-auto mt-11 mb-[120px] w-[min(1020px,90%)] phone:mt-7">
				<div className="mb-[26px] flex items-center justify-between gap-4">
					<h1
						ref={heading}
						tabIndex={-1}
						className="m-0 font-mincho text-[30px] font-semibold tracking-[.06em] text-ink outline-none phone:text-2xl"
					>
						家族
						{state.status === "loaded" && !isEmpty && (
							<small className="ml-1.5 font-sans text-sm font-normal tracking-normal text-sub">
								{state.people.length}人
							</small>
						)}
					</h1>
					{!isEmpty && (
						<button type="button" className={mainButton} onClick={open}>
							＋ 人物追加
						</button>
					)}
				</div>
				{state.status === "loading" && (
					<Panel>
						<p role="status" className="m-0 text-sub">
							読み込んでいます
						</p>
					</Panel>
				)}
				{state.status === "error" && (
					<Panel>
						<h2 className={panelTitle}>読み込めませんでした</h2>
						<p className={panelText}>時間をおいて、もう一度お試しください。</p>
						<button
							type="button"
							className={`${button} border-field-line bg-white hover:bg-hover`}
							onClick={reload}
						>
							もう一度読み込む
						</button>
					</Panel>
				)}
				{isEmpty && (
					<Panel>
						<h2 className={panelTitle}>まだ誰もいません</h2>
						<p className={panelText}>最初の1人を追加しましょう。</p>
						<button type="button" className={mainButton} onClick={open}>
							＋ 人物追加
						</button>
					</Panel>
				)}
				{state.status === "loaded" && !isEmpty && (
					<PeopleTable
						people={state.people}
						onDetail={(person, button) =>
							setOpened((now) => now ?? { kind: "detail", person, button })
						}
						onDelete={(person, button) =>
							setOpened((now) => now ?? { kind: "delete", person, button })
						}
					/>
				)}
			</main>
			{opened?.kind === "add" && (
				<PersonDialog
					key={opened.id}
					id={opened.id}
					reload={reload}
					onClose={close}
					onRegistered={() => {
						close();
						reload();
					}}
				/>
			)}
			{opened?.kind === "detail" && (
				<PersonDialog
					key={opened.person.id}
					id={opened.person.id}
					person={opened.person}
					reload={reload}
					onClose={close}
				/>
			)}
			{opened?.kind === "delete" && (
				<DeletePersonDialog
					key={opened.person.id}
					person={opened.person}
					reload={reload}
					onClose={close}
				/>
			)}
		</>
	);
}
