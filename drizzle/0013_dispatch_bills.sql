CREATE TABLE "dispatch_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"dispatch_id" uuid NOT NULL,
	"product_id" uuid,
	"product_name" text NOT NULL,
	"quantity_out" integer NOT NULL,
	"quantity_returned" integer,
	"return_reason" text,
	CONSTRAINT "dispatch_items_quantity_out_check" CHECK ("dispatch_items"."quantity_out" > 0),
	CONSTRAINT "dispatch_items_quantity_returned_check" CHECK ("dispatch_items"."quantity_returned" is null or ("dispatch_items"."quantity_returned" >= 0 and "dispatch_items"."quantity_returned" <= "dispatch_items"."quantity_out"))
);
--> statement-breakpoint
CREATE TABLE "dispatches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"store_id" uuid NOT NULL,
	"vehicle_id" uuid,
	"vehicle_number" text NOT NULL,
	"status" text DEFAULT 'out' NOT NULL,
	"out_at" timestamp with time zone DEFAULT now() NOT NULL,
	"out_by" uuid NOT NULL,
	"returned_at" timestamp with time zone,
	"returned_by" uuid,
	CONSTRAINT "dispatches_status_check" CHECK ("dispatches"."status" in ('out', 'returned')),
	CONSTRAINT "dispatches_returned_check" CHECK (("dispatches"."status" = 'returned') = ("dispatches"."returned_at" is not null))
);
--> statement-breakpoint
ALTER TABLE "dispatch_items" ADD CONSTRAINT "dispatch_items_dispatch_id_dispatches_id_fk" FOREIGN KEY ("dispatch_id") REFERENCES "public"."dispatches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dispatch_items" ADD CONSTRAINT "dispatch_items_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dispatches" ADD CONSTRAINT "dispatches_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dispatches" ADD CONSTRAINT "dispatches_vehicle_id_vehicles_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "dispatch_items_organization_id_idx" ON "dispatch_items" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "dispatch_items_dispatch_id_idx" ON "dispatch_items" USING btree ("dispatch_id");--> statement-breakpoint
CREATE INDEX "dispatch_items_product_id_idx" ON "dispatch_items" USING btree ("product_id");--> statement-breakpoint
CREATE INDEX "dispatches_organization_id_idx" ON "dispatches" USING btree ("organization_id");--> statement-breakpoint
CREATE UNIQUE INDEX "dispatches_organization_id_number_key" ON "dispatches" USING btree ("organization_id","number");--> statement-breakpoint
CREATE INDEX "dispatches_organization_id_store_id_out_at_idx" ON "dispatches" USING btree ("organization_id","store_id","out_at");--> statement-breakpoint
CREATE UNIQUE INDEX "dispatches_vehicle_id_out_key" ON "dispatches" USING btree ("vehicle_id") WHERE "dispatches"."status" = 'out';