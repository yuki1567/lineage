import type { InferResponseType } from "hono/client";
import type { api } from "../../api.ts";

export type Person = InferResponseType<typeof api.people.$get, 200>[number];
export type PersonDate = Person["birthDate"];
