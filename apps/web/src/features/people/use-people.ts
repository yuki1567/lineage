import { parseResponse } from "hono/client";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../../api.ts";
import type { Person } from "./types.ts";

export type PeopleState =
	| { status: "loading" }
	| { status: "error" }
	| { status: "loaded"; people: Person[] };

/** 全員を読み込む。ブラウザから直接読み、`reload` で読み直す。`reload` は、読み終わったら成功したかどうかを返す */
export function usePeople() {
	const [state, setState] = useState<PeopleState>({ status: "loading" });
	// 古い読み込みの結果が、新しい結果を上書きしないようにする
	const latest = useRef(0);

	const reload = useCallback(async () => {
		const mine = ++latest.current;
		// 一覧が出ているときは、読み直している間も前の一覧を出したままにする
		setState((now) => (now.status === "loaded" ? now : { status: "loading" }));
		try {
			const people = await parseResponse(api.people.$get());
			if (mine === latest.current) setState({ status: "loaded", people });
			return true;
		} catch {
			if (mine === latest.current) setState({ status: "error" });
			return false;
		}
	}, []);

	useEffect(() => {
		reload();
	}, [reload]);

	return { state, reload };
}
