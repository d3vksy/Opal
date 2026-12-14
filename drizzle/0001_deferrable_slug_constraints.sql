-- One change can move slugs between notes (a rename, a merge of share roots
-- or its undo), so uniqueness is checked at commit, not row by row.
-- A share slug only has to be unique among the owner's current share roots:
-- a note keeps its old one after it is unpublished.
ALTER TABLE "notes" DROP CONSTRAINT "notes_sibling_slug_key";--> statement-breakpoint
ALTER TABLE "notes" ADD CONSTRAINT "notes_sibling_slug_key" UNIQUE NULLS NOT DISTINCT ("owner_id", "parent_id", "slug") DEFERRABLE INITIALLY DEFERRED;--> statement-breakpoint
ALTER TABLE "notes" DROP CONSTRAINT "notes_share_slug_key";--> statement-breakpoint
ALTER TABLE "notes" ADD CONSTRAINT "notes_share_slug_key" EXCLUDE USING btree ("owner_id" WITH =, "share_slug" WITH =) WHERE ("is_share_root") DEFERRABLE INITIALLY DEFERRED;
