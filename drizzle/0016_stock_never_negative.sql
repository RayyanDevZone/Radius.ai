-- Stock never goes below 0 (see stock in src/db/schema.ts). Existing negative
-- quantities (sold more than was recorded) become 0 so the check can be added.
UPDATE "stock" SET "quantity" = 0, "updated_at" = now() WHERE "quantity" < 0;--> statement-breakpoint
ALTER TABLE "stock" ADD CONSTRAINT "stock_quantity_check" CHECK ("stock"."quantity" >= 0);