import {
	pgEnum,
	pgTable,
	smallint,
	text,
	timestamp,
	uuid,
} from "drizzle-orm/pg-core";

export const sexEnum = pgEnum("sex", ["male", "female", "unknown"]);
export const lifeStatusEnum = pgEnum("life_status", [
	"living",
	"deceased",
	"unknown",
]);

export const personStatusEnum = pgEnum("person_status", ["active", "deleted"]);

/** 氏名の長さや日付の組み合わせなど、業務の決まりはCHECKにせず、APIで確かめる */
export const people = pgTable("people", {
	id: uuid().primaryKey(),
	status: personStatusEnum().notNull().default("active"),
	fullName: text().notNull(),
	sex: sexEnum().notNull(),
	lifeStatus: lifeStatusEnum().notNull(),
	birthYear: smallint(),
	birthMonth: smallint(),
	birthDay: smallint(),
	deathYear: smallint(),
	deathMonth: smallint(),
	deathDay: smallint(),
	createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
	updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});
