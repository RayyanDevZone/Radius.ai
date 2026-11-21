-- Store-scoped data: products, shops, vehicles, employees and payments each
-- belong to one store. Hand-edited after `drizzle-kit generate` to backfill
-- existing rows before the columns become NOT NULL. Nothing is deleted.
--
-- Backfill rules
--   * A business that has data but no store gets a "Main store".
--   * Each row goes to the store it's used most in (deliveries / stock),
--     otherwise to the business's first store.
--   * A shop or product that was used by several stores is copied into each
--     of those stores, and that store's deliveries, payments, delivery items
--     and stock are pointed at its own copy. Copy ids are derived from
--     md5(original id || ':' || store id), so no mapping table is needed.
--   * Vehicles and employees keep one store. Old deliveries from another store
--     still show their vehicle / employee name (history only).

INSERT INTO "stores" ("organization_id", "name")
SELECT DISTINCT x."organization_id", 'Main store'
  FROM (
    SELECT "organization_id" FROM "products"
    UNION SELECT "organization_id" FROM "shops"
    UNION SELECT "organization_id" FROM "vehicles"
    UNION SELECT "organization_id" FROM "employee_profile"
    UNION SELECT "organization_id" FROM "payments"
  ) x
 WHERE NOT EXISTS (SELECT 1 FROM "stores" s WHERE s."organization_id" = x."organization_id");--> statement-breakpoint

ALTER TABLE "employee_profile" ADD COLUMN "store_id" uuid;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "store_id" uuid;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "store_id" uuid;--> statement-breakpoint
ALTER TABLE "shops" ADD COLUMN "store_id" uuid;--> statement-breakpoint
ALTER TABLE "vehicles" ADD COLUMN "store_id" uuid;--> statement-breakpoint

-- Shops: the store with the most deliveries to the shop, else the first store.
UPDATE "shops" sh SET "store_id" = coalesce(
  (SELECT d."store_id" FROM "deliveries" d JOIN "stores" st ON st."id" = d."store_id"
    WHERE d."shop_id" = sh."id" AND d."organization_id" = sh."organization_id"
    GROUP BY d."store_id", st."created_at" ORDER BY count(*) DESC, st."created_at" LIMIT 1),
  (SELECT st."id" FROM "stores" st WHERE st."organization_id" = sh."organization_id" ORDER BY st."created_at" LIMIT 1)
);--> statement-breakpoint

-- Products: the store that stocks / sells it most, else the first store.
UPDATE "products" p SET "store_id" = coalesce(
  (SELECT u."store_id" FROM (
      SELECT s."store_id" FROM "stock" s WHERE s."product_id" = p."id"
      UNION ALL
      SELECT d."store_id" FROM "delivery_items" i JOIN "deliveries" d ON d."id" = i."delivery_id" WHERE i."product_id" = p."id"
    ) u JOIN "stores" st ON st."id" = u."store_id" AND st."organization_id" = p."organization_id"
    GROUP BY u."store_id", st."created_at" ORDER BY count(*) DESC, st."created_at" LIMIT 1),
  (SELECT st."id" FROM "stores" st WHERE st."organization_id" = p."organization_id" ORDER BY st."created_at" LIMIT 1)
);--> statement-breakpoint

-- Vehicles: the store with the most deliveries using it, else the first store.
UPDATE "vehicles" v SET "store_id" = coalesce(
  (SELECT d."store_id" FROM "deliveries" d JOIN "stores" st ON st."id" = d."store_id"
    WHERE d."vehicle_id" = v."id" AND d."organization_id" = v."organization_id"
    GROUP BY d."store_id", st."created_at" ORDER BY count(*) DESC, st."created_at" LIMIT 1),
  (SELECT st."id" FROM "stores" st WHERE st."organization_id" = v."organization_id" ORDER BY st."created_at" LIMIT 1)
);--> statement-breakpoint

-- Employees: the store with the most deliveries assigned to them, else the first store.
UPDATE "employee_profile" e SET "store_id" = coalesce(
  (SELECT d."store_id" FROM "deliveries" d JOIN "stores" st ON st."id" = d."store_id"
    WHERE d."assigned_to" = e."user_id" AND d."organization_id" = e."organization_id"
    GROUP BY d."store_id", st."created_at" ORDER BY count(*) DESC, st."created_at" LIMIT 1),
  (SELECT st."id" FROM "stores" st WHERE st."organization_id" = e."organization_id" ORDER BY st."created_at" LIMIT 1)
);--> statement-breakpoint

-- Copy shops used by other stores into those stores.
INSERT INTO "shops" ("id", "organization_id", "store_id", "firm_name", "firm_address", "owner_name", "mobile", "created_at", "updated_at")
SELECT DISTINCT ON (s."id", d."store_id")
       md5(s."id"::text || ':' || d."store_id"::text)::uuid, s."organization_id", d."store_id",
       s."firm_name", s."firm_address", s."owner_name", s."mobile", s."created_at", now()
  FROM "deliveries" d
  JOIN "shops" s ON s."id" = d."shop_id"
 WHERE d."store_id" <> s."store_id";--> statement-breakpoint

UPDATE "deliveries" d SET "shop_id" = md5(d."shop_id"::text || ':' || d."store_id"::text)::uuid
  FROM "shops" s
 WHERE s."id" = d."shop_id" AND s."store_id" <> d."store_id";--> statement-breakpoint

-- Payments: collected on a delivery → that delivery's store and shop copy;
-- otherwise the shop's store.
UPDATE "payments" p SET "store_id" = d."store_id", "shop_id" = d."shop_id"
  FROM "deliveries" d
 WHERE d."id" = p."delivery_id";--> statement-breakpoint

UPDATE "payments" p SET "store_id" = s."store_id"
  FROM "shops" s
 WHERE p."store_id" IS NULL AND s."id" = p."shop_id";--> statement-breakpoint

-- Copy products stocked or sold by other stores into those stores.
INSERT INTO "products" ("id", "organization_id", "store_id", "name", "price", "size_value", "size_unit", "unit", "hsn_code", "created_at", "updated_at")
SELECT md5(p."id"::text || ':' || u."store_id"::text)::uuid, p."organization_id", u."store_id",
       p."name", p."price", p."size_value", p."size_unit", p."unit", p."hsn_code", p."created_at", now()
  FROM "products" p
  JOIN (
    SELECT "product_id", "store_id" FROM "stock"
    UNION
    SELECT i."product_id", d."store_id" FROM "delivery_items" i JOIN "deliveries" d ON d."id" = i."delivery_id" WHERE i."product_id" IS NOT NULL
  ) u ON u."product_id" = p."id"
 WHERE u."store_id" <> p."store_id";--> statement-breakpoint

UPDATE "stock" s SET "product_id" = md5(s."product_id"::text || ':' || s."store_id"::text)::uuid
  FROM "products" p
 WHERE p."id" = s."product_id" AND p."store_id" <> s."store_id";--> statement-breakpoint

UPDATE "delivery_items" i SET "product_id" = md5(i."product_id"::text || ':' || d."store_id"::text)::uuid
  FROM "deliveries" d, "products" p
 WHERE d."id" = i."delivery_id" AND p."id" = i."product_id" AND p."store_id" <> d."store_id";--> statement-breakpoint

ALTER TABLE "employee_profile" ALTER COLUMN "store_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "payments" ALTER COLUMN "store_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ALTER COLUMN "store_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "shops" ALTER COLUMN "store_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "vehicles" ALTER COLUMN "store_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "employee_profile" ADD CONSTRAINT "employee_profile_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shops" ADD CONSTRAINT "shops_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "employee_profile_organization_id_store_id_idx" ON "employee_profile" USING btree ("organization_id","store_id");--> statement-breakpoint
CREATE INDEX "payments_organization_id_store_id_idx" ON "payments" USING btree ("organization_id","store_id");--> statement-breakpoint
CREATE INDEX "products_organization_id_store_id_idx" ON "products" USING btree ("organization_id","store_id");--> statement-breakpoint
CREATE INDEX "shops_organization_id_store_id_idx" ON "shops" USING btree ("organization_id","store_id");--> statement-breakpoint
CREATE INDEX "vehicles_organization_id_store_id_idx" ON "vehicles" USING btree ("organization_id","store_id");
