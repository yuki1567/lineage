CREATE TYPE "public"."person_status" AS ENUM('active', 'deleted');--> statement-breakpoint
ALTER TABLE "people" ADD COLUMN "status" "person_status" DEFAULT 'active' NOT NULL;