ALTER TABLE "organization_profile" ADD COLUMN "contact_email" text;--> statement-breakpoint
ALTER TABLE "organization_profile" ADD COLUMN "address" text;--> statement-breakpoint
ALTER TABLE "organization_profile" ADD COLUMN "default_store_id" uuid;--> statement-breakpoint
ALTER TABLE "organization_profile" ADD COLUMN "notify_channel" text DEFAULT 'whatsapp' NOT NULL;--> statement-breakpoint
ALTER TABLE "organization_profile" ADD COLUMN "notify_new_bill" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "organization_profile" ADD COLUMN "notify_low_stock" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "organization_profile" ADD COLUMN "notify_delivery_status" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "organization_profile" ADD COLUMN "notify_daily_summary" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "stores" ADD COLUMN "opens_at" time;--> statement-breakpoint
ALTER TABLE "stores" ADD COLUMN "closes_at" time;--> statement-breakpoint
ALTER TABLE "organization_profile" ADD CONSTRAINT "organization_profile_default_store_id_stores_id_fk" FOREIGN KEY ("default_store_id") REFERENCES "public"."stores"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organization_profile" ADD CONSTRAINT "organization_profile_notify_channel_check" CHECK ("organization_profile"."notify_channel" in ('whatsapp', 'telegram'));