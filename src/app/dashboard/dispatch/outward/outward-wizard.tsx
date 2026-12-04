"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useId, useState } from "react";
import { createOutward } from "@/lib/dispatch-actions";
import type { DispatchProduct, DispatchVehicle } from "@/lib/dispatch-data";
import { MAX_QUANTITY } from "@/lib/deliveries";
import { fill } from "@/lib/format";
import type { Dictionary } from "@/i18n/dictionaries";
import { Icon } from "../../_components/section";
import { BigButton, BigSearch, BottomBar, Empty, StepButton, matches } from "../../_components/wizard";
import { ChosenVehicle, StepHeader, VehicleButton } from "../dispatch-parts";

type D = Dictionary["dashboard"];

/**
 * Outward bill, one question per screen:
 *   1. Vehicle   tap the vehicle that's leaving (vehicles already out can't be picked)
 *   2. Products  tap to add, − / + (or type) how many are loaded
 *   3. Save      check the list, save → the bill
 * The step lives in the URL (?step=…), so the phone's Back button goes back one step.
 */
const STEPS = ["vehicle", "products", "review"] as const;
type Step = (typeof STEPS)[number];

export function OutwardWizard({ d, storeName, vehicles, products }: { d: D; storeName: string; vehicles: DispatchVehicle[]; products: DispatchProduct[] }) {
  const t = d.dispatch;
  const o = t.outwardFlow;
  const router = useRouter();
  const searchParams = useSearchParams();

  const [vehicleId, setVehicleId] = useState<string | null>(null);
  // productId → quantity as typed; order = order added, so the bill reads naturally.
  const [qty, setQty] = useState<Record<string, string>>({});
  const [order, setOrder] = useState<string[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const vehicle = vehicles.find((v) => v.id === vehicleId) ?? null;
  const productById = new Map(products.map((p) => [p.id, p]));
  const lines = order
    .map((id) => ({ product: productById.get(id), quantity: Number(qty[id]) }))
    .filter((l): l is { product: DispatchProduct; quantity: number } => !!l.product && Number.isInteger(l.quantity) && l.quantity > 0);
  const itemsOk = lines.length > 0 && lines.length === order.length;
  const totalQty = lines.reduce((a, l) => a + l.quantity, 0);

  const wanted = searchParams.get("step");
  const step: Step = wanted === "review" && vehicle && itemsOk ? "review" : (wanted === "products" || wanted === "review") && vehicle ? "products" : "vehicle";
  const stepIndex = STEPS.indexOf(step);
  const unitOf = (p: DispatchProduct) => (p.unit ? d.products.units[p.unit] : "");

  const goTo = (next: Step) => {
    setError(null);
    window.history.pushState(null, "", next === "vehicle" ? "?" : `?step=${next}`);
    window.scrollTo({ top: 0 });
  };
  const goBack = () => {
    setError(null);
    if (wanted) window.history.back();
    else router.push("/dashboard/dispatch");
  };

  function setQuantity(id: string, value: string) {
    const clean = value.replace(/\D/g, "").slice(0, String(MAX_QUANTITY).length);
    setQty((q) => ({ ...q, [id]: clean !== "" && Number(clean) > MAX_QUANTITY ? String(MAX_QUANTITY) : clean }));
  }
  function addProduct(id: string) {
    if (!order.includes(id)) setOrder((list) => [...list, id]);
    setQty((q) => ({ ...q, [id]: q[id] && Number(q[id]) > 0 ? q[id] : "1" }));
  }
  function removeProduct(id: string) {
    setOrder((list) => list.filter((x) => x !== id));
    setQty((q) => {
      const next = { ...q };
      delete next[id];
      return next;
    });
  }
  function bump(id: string, delta: number) {
    const n = (Number(qty[id]) || 0) + delta;
    if (n <= 0) removeProduct(id);
    else setQuantity(id, String(n));
  }

  async function save() {
    if (!vehicle || !itemsOk) return;
    setError(null);
    setPending(true);
    try {
      const result = await createOutward({ vehicleId: vehicle.id, items: lines.map((l) => ({ productId: l.product.id, quantity: String(l.quantity) })) });
      if (result.ok) {
        router.replace(`/dashboard/dispatch/${result.id}?saved=1`);
        return;
      }
      setError(result.error === "invalid_input" ? t.errors[result.field] : t.errors[result.error]);
      setPending(false);
    } catch {
      setError(t.errors.failed);
      setPending(false);
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-5 pb-2" data-testid="outward-wizard" data-step={step}>
      <StepHeader
        title={o.title}
        subtitle={storeName}
        backLabel={t.back}
        onBack={goBack}
        steps={STEPS.map((s) => o.steps[s])}
        current={stepIndex}
        stepOf={t.stepOf}
      />

      {step !== "vehicle" && vehicle && (
        <ChosenVehicle number={vehicle.number} typeLabel={d.vehicles.types[vehicle.type]} changeLabel={t.change} onChange={() => history.go(-stepIndex)} />
      )}

      {step === "vehicle" && (
        <section aria-labelledby="outward-vehicle-title" className="flex flex-col gap-4">
          <h2 id="outward-vehicle-title" className="text-2xl">
            {o.vehicleTitle}
          </h2>
          {vehicles.length === 0 ? (
            <Empty text={o.vehicleEmpty} />
          ) : (
            <ul className="flex flex-col gap-2.5" data-testid="outward-vehicles">
              {vehicles.map((v) => (
                <li key={v.id}>
                  <VehicleButton
                    number={v.number}
                    typeLabel={d.vehicles.types[v.type]}
                    selected={v.id === vehicleId}
                    disabled={!!v.outDispatchId}
                    badge={v.outDispatchId ? t.status.out : undefined}
                    note={v.outDispatchId ? o.vehicleOutHint : undefined}
                    onClick={() => {
                      setVehicleId(v.id);
                      goTo("products");
                    }}
                  />
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {step === "products" && (
        <>
          <ProductPicker d={d} products={products} qty={qty} unitOf={unitOf} onAdd={addProduct} onStep={bump} onType={setQuantity} onRemove={removeProduct} />
          <BottomBar>
            <div className="min-w-0 flex-1">
              <p className="text-xs text-muted">
                {lines.length === 0 ? o.none : lines.length === 1 ? t.productsOne : fill(t.products, { n: lines.length })}
              </p>
              <p className="truncate text-2xl font-semibold tabular-nums">{fill(o.totalQty, { n: totalQty })}</p>
            </div>
            <BigButton onClick={() => goTo("review")} disabled={!itemsOk} testId="outward-next">
              {t.next}
              <Icon name="arrowRight" className="h-5 w-5" />
            </BigButton>
          </BottomBar>
        </>
      )}

      {step === "review" && vehicle && (
        <>
          <section aria-labelledby="outward-review-title" className="flex flex-col gap-4">
            <h2 id="outward-review-title" className="text-2xl">
              {o.reviewTitle}
            </h2>
            <div className="overflow-hidden rounded-2xl border border-accent-strong/60 bg-surface/80 shadow-sm">
              <div className="flex justify-between bg-accent/60 px-4 py-2 text-xs font-bold uppercase tracking-[0.12em]">
                <span>{t.bill.product}</span>
                <span>{t.bill.qty}</span>
              </div>
              <ul className="divide-y divide-foreground/10" data-testid="outward-review">
                {lines.map(({ product, quantity }) => (
                  <li key={product.id} className="flex items-baseline justify-between gap-3 px-4 py-3">
                    <span className="font-medium">{product.name}</span>
                    <span className="shrink-0 font-semibold tabular-nums">
                      {quantity} <span className="text-sm font-normal text-muted">{unitOf(product)}</span>
                    </span>
                  </li>
                ))}
              </ul>
              <div className="flex justify-between border-t border-foreground/10 px-4 py-3 font-semibold">
                <span>{t.bill.total}</span>
                <span className="tabular-nums">{totalQty}</span>
              </div>
            </div>
            <button type="button" onClick={() => history.back()} className="self-start text-sm font-medium text-brand underline-offset-2 hover:underline">
              {t.change}
            </button>
            <p className="rounded-2xl bg-accent/50 px-4 py-3 text-sm">{o.reviewHint}</p>
          </section>
          {error && (
            <p role="alert" className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-base text-red-700">
              {error}
            </p>
          )}
          <BottomBar>
            <div className="min-w-0 flex-1">
              <p className="text-xs text-muted">{lines.length === 1 ? t.productsOne : fill(t.products, { n: lines.length })}</p>
              <p className="truncate text-2xl font-semibold tabular-nums">{fill(o.totalQty, { n: totalQty })}</p>
            </div>
            <BigButton onClick={save} disabled={pending} busy={pending} testId="outward-save">
              {pending ? o.pending : o.submit}
              {!pending && <Icon name="check" className="h-5 w-5" />}
            </BigButton>
          </BottomBar>
        </>
      )}
    </div>
  );
}

function ProductPicker({
  d,
  products,
  qty,
  unitOf,
  onAdd,
  onStep,
  onType,
  onRemove,
}: {
  d: D;
  products: DispatchProduct[];
  qty: Record<string, string>;
  unitOf: (p: DispatchProduct) => string;
  onAdd: (id: string) => void;
  onStep: (id: string, delta: number) => void;
  onType: (id: string, value: string) => void;
  onRemove: (id: string) => void;
}) {
  const o = d.dispatch.outwardFlow;
  const uid = useId();
  const [query, setQuery] = useState("");
  const filtered = query.trim() ? products.filter((p) => matches(p.name, query)) : products;

  return (
    <section aria-labelledby="outward-products-title" className="flex flex-col gap-4">
      <h2 id="outward-products-title" className="text-2xl">
        {o.productsTitle}
      </h2>
      {products.length === 0 ? (
        <Empty text={o.productsEmpty} />
      ) : (
        <>
          {products.length > 6 && <BigSearch value={query} onChange={setQuery} placeholder={o.search} clearLabel={d.search.clear} testId="outward-product-search" />}
          {filtered.length === 0 ? (
            <Empty text={o.noResults} />
          ) : (
            <ul className="flex flex-col gap-2.5" data-testid="outward-products">
              {filtered.map((p) => {
                const selected = p.id in qty;
                const n = Number(qty[p.id]) || 0;
                const unit = unitOf(p);
                const stockLine = `${fill(o.inStock, { n: p.inStock })}${unit ? ` ${unit.toLowerCase()}` : ""}`;
                const over = selected && n > p.inStock;
                return (
                  <li
                    key={p.id}
                    className={`rounded-2xl border bg-surface/80 shadow-sm transition ${selected ? "border-brand ring-2 ring-brand/25" : "border-accent-strong/60"}`}
                  >
                    {!selected ? (
                      <button type="button" onClick={() => onAdd(p.id)} className="flex w-full items-center gap-3 p-4 text-left active:scale-[0.99]">
                        <span className="flex min-w-0 flex-1 flex-col">
                          <span className="text-lg font-semibold leading-snug">{p.name}</span>
                          <span className={`text-sm ${p.inStock <= 0 ? "text-amber-800" : "text-muted"}`}>{stockLine}</span>
                        </span>
                        <span className="flex h-12 shrink-0 items-center gap-1.5 rounded-xl bg-foreground px-4 text-sm font-medium text-background">
                          <Icon name="plus" className="h-5 w-5" />
                          <span className="sr-only sm:not-sr-only">{o.add}</span>
                        </span>
                      </button>
                    ) : (
                      <div className="flex flex-col gap-3 p-4">
                        <div className="flex items-start gap-3">
                          <div className="flex min-w-0 flex-1 flex-col">
                            <span className="text-lg font-semibold leading-snug">{p.name}</span>
                            <span className="text-sm text-muted">{stockLine}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => onRemove(p.id)}
                            aria-label={`${o.remove}: ${p.name}`}
                            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-muted transition hover:bg-red-50 hover:text-red-700"
                          >
                            <Icon name="x" className="h-5 w-5" />
                          </button>
                        </div>
                        <div className="flex flex-wrap items-center gap-2" role="group" aria-labelledby={`${uid}-${p.id}-q`}>
                          <span id={`${uid}-${p.id}-q`} className="sr-only">
                            {o.qty} {p.name}
                          </span>
                          <StepButton label={o.less} icon="minus" onClick={() => onStep(p.id, -1)} />
                          <input
                            type="text"
                            inputMode="numeric"
                            pattern="[0-9]*"
                            value={qty[p.id]}
                            onChange={(e) => onType(p.id, e.target.value)}
                            onFocus={(e) => e.currentTarget.select()}
                            aria-label={`${o.qty} ${p.name}`}
                            aria-invalid={n < 1 ? true : undefined}
                            data-testid="outward-qty"
                            className="h-14 w-24 rounded-xl border border-accent-strong/80 bg-background text-center text-2xl font-semibold tabular-nums outline-none focus:border-foreground focus:ring-4 focus:ring-accent/70 aria-invalid:border-red-600"
                          />
                          <StepButton label={o.more} icon="plus" onClick={() => onStep(p.id, 1)} />
                          {unit && <span className="text-sm text-muted">{unit}</span>}
                        </div>
                        {/* Allowed (stock may not be up to date), but worth a second look. */}
                        {over && (
                          <p className="flex items-center gap-1.5 text-sm text-amber-800">
                            <Icon name="alert" className="h-4 w-4" />
                            {fill(o.overStock, { n: p.inStock })}
                          </p>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
