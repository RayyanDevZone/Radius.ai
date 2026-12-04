"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { startTransition, useId, useMemo, useState, type ReactNode } from "react";
import { createBill, type CreateBillResult } from "@/lib/bill-actions";
import type { BillProduct, BillShop } from "@/lib/bill-form-data";
import { BILL_DISCOUNT_TYPES, lineDiscountPaise, oldPaidPaise, paidNowPaise, type BillDiscountType, type BillMoneyMethod, type BillPaidHow, type BillPayType } from "@/lib/bills";
import { MAX_QUANTITY } from "@/lib/deliveries";
import { fill } from "@/lib/format";
import { cleanMoney, fromPaise, isMoney, moneyFormatter, toPaise } from "@/lib/money";
import type { Dictionary } from "@/i18n/dictionaries";
import { Icon, type IconName } from "../_components/section";
import { BillReceiptScreen } from "./bill-receipt";
import { InlineLoader } from "@/components/loader";

type D = Dictionary["dashboard"];
type B = D["bill"];

/**
 * The employee's "Generate bill" flow, made for phones and for people who
 * don't use apps much: one question per screen, big tap targets, a sticky
 * bottom bar with the running total and the one next action.
 *
 *   1. Shop      search by shop, owner, phone or address; tap to choose
 *   2. Products  tap to add, − / + (or type) the quantity; price is fixed
 *   3. Payment   one card per product, each with an optional "Discount"
 *                (₹ off the line, ₹ off each unit, or a %); optional "+ Old balance" (adds some
 *                of what the shop owed before to the total), then cash / online / credit, full or
 *                part, amount → Save
 *
 * The step lives in the URL (?step=…) through history.pushState, so the
 * phone's Back button goes back one step instead of leaving the bill.
 */

const STEPS = ["shop", "products", "payment"] as const;
type Step = (typeof STEPS)[number];


/** A line's discount as typed: how it's counted, and the number ("" while empty). */
type LineDiscount = { type: BillDiscountType; value: string };

/** A product on the bill. discount is null when not added; offPaise is null while it isn't valid. */
type Line = { product: BillProduct; quantity: number; discount: LineDiscount | null; grossPaise: bigint; offPaise: bigint | null };

type Done = Extract<CreateBillResult, { ok: true }> & { shopName: string; shopMobile: string };

/** "Sharma Store" matches "sharma", "98765 43210" matches "+919876543210". */
const compact = (s: string) => s.toLowerCase().replace(/[\s+\-()]/g, "");
function matches(haystack: string, query: string) {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const hay = compact(haystack);
  return tokens.every((t) => hay.includes(compact(t)));
}

/** "25.000" → "25", "0.500" → "0.5" */
const trimNumber = (v: string) => (v.includes(".") ? v.replace(/\.?0+$/, "") : v);

export function BillWizard({
  d,
  locale,
  storeName,
  shops,
  products,
  paymentQr,
}: {
  d: D;
  locale: string;
  storeName: string;
  shops: BillShop[];
  products: BillProduct[];
  paymentQr: string | null;
}) {
  const b = d.bill;
  const router = useRouter();
  const searchParams = useSearchParams();
  const money = moneyFormatter(locale);

  const [shopId, setShopId] = useState<string | null>(null);
  // productId → quantity as typed (string, so the field can be empty while typing).
  const [qty, setQty] = useState<Record<string, string>>({});
  // Order products were added in, so the payment summary reads naturally.
  const [order, setOrder] = useState<string[]>([]);
  // productId → discount as typed. A key is there while its discount field is open.
  const [discount, setDiscount] = useState<Record<string, LineDiscount>>({});
  const [payType, setPayType] = useState<BillPayType | null>(null);
  const [paidHow, setPaidHow] = useState<BillPaidHow | null>(null);
  const [paidAmount, setPaidAmount] = useState("");
  const [creditMethod, setCreditMethod] = useState<BillMoneyMethod>("cash");
  // "+ Old balance": also collect some of what the shop owed before this bill.
  const [oldOpen, setOldOpen] = useState(false);
  const [oldAmount, setOldAmount] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Done | null>(null);

  const shop = shops.find((s) => s.id === shopId) ?? null;
  const productById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const lines: Line[] = order
    .map((id) => ({ product: productById.get(id), quantity: Number(qty[id]) }))
    .filter((l): l is { product: BillProduct; quantity: number } => !!l.product && Number.isInteger(l.quantity) && l.quantity > 0)
    .map(({ product, quantity }) => {
      const d = discount[product.id] ?? null;
      return {
        product,
        quantity,
        discount: d,
        grossPaise: toPaise(product.price) * BigInt(quantity),
        offPaise: d ? lineDiscountPaise(product.price, quantity, d.type, cleanMoney(d.value) || "0") : BigInt(0),
      };
    });
  // An invalid discount counts as none in the running total; saving is blocked until it's fixed.
  const totalPaise = lines.reduce((acc, l) => acc + l.grossPaise - (l.offPaise ?? BigInt(0)), BigInt(0));
  const itemsOk = lines.length > 0 && lines.length === order.length;
  const discountsOk = lines.every((l) => l.offPaise !== null);

  // The URL asks for a step; only show it if the earlier steps are filled in.
  const wanted = searchParams.get("step");
  const step: Step = wanted === "payment" && shop && itemsOk ? "payment" : (wanted === "products" || wanted === "payment") && shop ? "products" : "shop";
  const stepIndex = STEPS.indexOf(step);

  const goTo = (next: Step) => {
    setError(null);
    window.history.pushState(null, "", next === "shop" ? "?" : `?step=${next}`);
    window.scrollTo({ top: 0 });
  };
  const goBack = () => {
    setError(null);
    if (wanted) window.history.back();
    else router.push("/dashboard");
  };

  function chooseShop(id: string) {
    // The old balance belongs to the shop, so a new shop starts without it.
    if (id !== shopId) {
      setOldOpen(false);
      setOldAmount("");
    }
    setShopId(id);
    goTo("products");
  }

  function setQuantity(id: string, value: string) {
    const clean = value.replace(/\D/g, "").slice(0, String(MAX_QUANTITY).length);
    const capped = clean !== "" && Number(clean) > MAX_QUANTITY ? String(MAX_QUANTITY) : clean;
    setQty((q) => ({ ...q, [id]: capped }));
  }
  function addProduct(id: string) {
    if (!order.includes(id)) setOrder((o) => [...o, id]);
    setQty((q) => ({ ...q, [id]: q[id] && Number(q[id]) > 0 ? q[id] : "1" }));
  }
  /** null removes the line's discount; otherwise opens it / changes its type or number. */
  function setLineDiscount(id: string, patch: Partial<LineDiscount> | null) {
    setError(null);
    setDiscount((d) => {
      const next = { ...d };
      if (patch === null) delete next[id];
      else {
        const cur = next[id] ?? { type: "total" as const, value: "" };
        next[id] = { type: patch.type ?? cur.type, value: patch.value !== undefined ? patch.value.replace(/[^\d.,]/g, "") : cur.value };
      }
      return next;
    });
  }
  function removeProduct(id: string) {
    setOrder((o) => o.filter((x) => x !== id));
    setDiscount((d) => {
      const next = { ...d };
      delete next[id];
      return next;
    });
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

  // Old balance added on top of the bill: what the shop owed before (only
  // when it owes something), up to all of it.
  const owedPaise = shop && isMoney(shop.balance.replace("-", "")) ? toPaise(shop.balance) : BigInt(0);
  const oldInput = cleanMoney(oldAmount) || "0";
  const oldAddPaise: bigint | null = !oldOpen
    ? BigInt(0)
    : (() => {
        const v = oldPaidPaise(oldInput, owedPaise);
        return v !== null && v > BigInt(0) ? v : null;
      })();
  const oldError = oldOpen && oldAddPaise === null && (oldAmount.trim() !== "" || !!error) ? b.errors.oldPaid : null;
  /** What they pay against now: the bill, plus the old balance when added. */
  const payTotalPaise = totalPaise + (oldAddPaise ?? BigInt(0));

  // Payment maths on that total, shown live and checked again on the server.
  const paidInput = cleanMoney(paidAmount) || "0";
  const isPart = payType === "credit" || paidHow === "part";
  const paidPaise =
    payType && (payType === "credit" || paidHow) ? paidNowPaise({ payType, paidHow: paidHow ?? "part", paidAmount: paidInput }, payTotalPaise) : null;
  const amountTyped = paidAmount.trim() !== "";
  // Show the amount error once they have typed something, or tried to save.
  const amountError =
    isPart && paidPaise === null && (amountTyped || !!error) ? (payType === "credit" ? b.errors.paidAmountCredit : b.errors.paidAmount) : null;
  const duePaise = paidPaise === null ? null : payTotalPaise - paidPaise;
  // Checks run on tap, so a wrong choice shows a message instead of a dead button.
  const canSave = !!shop && itemsOk && !pending;

  async function save() {
    if (!shop) return;
    setError(null);
    if (!discountsOk) return setError(b.errors.discount);
    if (!payType || (payType !== "credit" && !paidHow)) return setError(b.errors.payType);
    if (paidPaise === null) return setError(payType === "credit" ? b.errors.paidAmountCredit : b.errors.paidAmount);
    if (oldAddPaise === null) return setError(b.errors.oldPaid);
    // Money taken now goes to the old balance first (oldest dues first, like
    // the shop's account), the rest to this bill. The server stores them as
    // two payments: the old balance on its own, the rest on the bill.
    const oldPaidNow = paidPaise < oldAddPaise ? paidPaise : oldAddPaise;
    const billPaid = paidPaise - oldPaidNow;
    const method: BillMoneyMethod = payType === "credit" ? creditMethod : payType;
    const billFull = payType !== "credit" && paidHow === "full";
    setPending(true);
    try {
      const result = await createBill({
        shopId: shop.id,
        items: lines.map((l) => ({
          productId: l.product.id,
          quantity: String(l.quantity),
          discountType: l.discount?.type ?? "total",
          discount: (l.discount && cleanMoney(l.discount.value)) || "0",
        })),
        // Nothing left for the bill after the old balance: the bill is on credit.
        payType: billFull || billPaid > BigInt(0) ? payType : "credit",
        paidHow: billFull ? "full" : "part",
        paidAmount: fromPaise(billPaid),
        creditMethod: method,
        oldPaid: fromPaise(oldPaidNow),
        oldMethod: method,
      });
      if (result.ok) {
        setDone({ ...result, shopName: shop.firmName, shopMobile: shop.mobile });
        window.history.replaceState(null, "", "?");
        window.scrollTo({ top: 0 });
        startTransition(() => router.refresh());
      } else if (result.error === "invalid_input") {
        setError(result.field === "paidAmount" && payType === "credit" ? b.errors.paidAmountCredit : b.errors[result.field]);
      } else {
        setError(b.errors[result.error]);
      }
    } catch {
      setError(b.errors.failed);
    } finally {
      setPending(false);
    }
  }

  function startOver() {
    setShopId(null);
    setQty({});
    setOrder([]);
    setDiscount({});
    setPayType(null);
    setPaidHow(null);
    setPaidAmount("");
    setCreditMethod("cash");
    setOldOpen(false);
    setOldAmount("");
    setError(null);
    setDone(null);
    window.scrollTo({ top: 0 });
  }

  if (done?.receipt) {
    return <BillReceiptScreen d={d} locale={locale} receipt={done.receipt} shopMobile={done.shopMobile} onAgain={startOver} />;
  }
  if (done) return <DoneScreen b={b} done={done} money={money} onAgain={startOver} />;

  const unitLabel = (p: BillProduct) => (p.unit ? d.products.units[p.unit] : null);

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-5 pb-2" data-testid="bill-wizard" data-step={step}>
      {/* Top: back, title, progress */}
      <header className="flex flex-col gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={goBack}
            aria-label={b.back}
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-accent-strong/60 bg-surface/70 transition hover:bg-accent/60"
          >
            <Icon name="arrowLeft" className="h-6 w-6" />
          </button>
          <div className="min-w-0">
            <h1 className="text-3xl leading-tight">{b.title}</h1>
            <p className="truncate text-sm text-muted">{fill(b.from, { store: storeName })}</p>
          </div>
        </div>

        <ol className="grid grid-cols-3 gap-2" aria-label={fill(b.stepOf, { n: stepIndex + 1, total: STEPS.length })}>
          {STEPS.map((s, i) => (
            <li key={s} aria-current={i === stepIndex ? "step" : undefined} className="flex flex-col gap-1.5">
              <span className={`h-1.5 rounded-full transition-colors ${i <= stepIndex ? "bg-brand" : "bg-foreground/10"}`} />
              <span className={`text-xs font-medium ${i === stepIndex ? "text-foreground" : "text-muted"}`}>
                {i + 1}. {b.steps[s]}
              </span>
            </li>
          ))}
        </ol>
      </header>

      {step !== "shop" && shop && (
        // The shop is only set after our own pushState, so going back stepIndex entries lands on the shop step.
        <ChosenShop b={b} shop={shop} money={money} onChange={() => history.go(-stepIndex)} />
      )}

      {step === "shop" && <ShopStep b={b} clearLabel={d.search.clear} shops={shops} selectedId={shopId} money={money} onChoose={chooseShop} />}

      {step === "products" && (
        <>
          <ProductStep
            b={b}
            clearLabel={d.search.clear}
            products={products}
            qty={qty}
            money={money}
            unitLabel={unitLabel}
            sizeUnits={d.products.sizeUnits}
            onAdd={addProduct}
            onStep={bump}
            onType={setQuantity}
            onRemove={removeProduct}
          />
          <BottomBar>
            <div className="min-w-0 flex-1">
              <p className="text-xs text-muted">
                {lines.length === 0 ? b.products.none : lines.length === 1 ? b.products.selectedOne : fill(b.products.selected, { n: lines.length })}
              </p>
              <p className="truncate text-2xl font-semibold tabular-nums" data-testid="bill-total">
                {money(fromPaise(totalPaise))}
              </p>
            </div>
            <BigButton onClick={() => goTo("payment")} disabled={!itemsOk} testId="bill-next">
              {b.next}
              <Icon name="arrowRight" className="h-5 w-5" />
            </BigButton>
          </BottomBar>
        </>
      )}

      {step === "payment" && shop && (
        <>
          <PaymentStep
            b={b}
            money={money}
            lines={lines}
            unitLabel={unitLabel}
            onDiscount={setLineDiscount}
            totalPaise={totalPaise}
            payTotalPaise={payTotalPaise}
            oldBalance={shop.balance}
            owedPaise={owedPaise}
            oldOpen={oldOpen}
            oldAmount={oldAmount}
            oldAddPaise={oldAddPaise}
            oldError={oldError}
            onOldOpen={(open) => {
              setOldOpen(open);
              setError(null);
              if (!open) setOldAmount("");
            }}
            onOldAmount={setOldAmount}
            paymentQr={paymentQr}
            payType={payType}
            paidHow={paidHow}
            paidAmount={paidAmount}
            creditMethod={creditMethod}
            amountError={amountError}
            paidPaise={paidPaise}
            duePaise={duePaise}
            onPayType={(v) => {
              setPayType(v);
              setError(null);
              if (v === "credit") setPaidHow(null);
            }}
            onPaidHow={(v) => {
              setPaidHow(v);
              setError(null);
            }}
            onPaidAmount={setPaidAmount}
            onCreditMethod={setCreditMethod}
            onEditItems={() => history.back()}
          />
          {error && !amountError && !oldError && (
            <p role="alert" className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-base text-red-700">
              {error}
            </p>
          )}
          <BottomBar>
            <div className="min-w-0 flex-1">
              <p className="text-xs text-muted">{oldAddPaise ? b.payment.newTotal : b.payment.billTotal}</p>
              <p className="truncate text-2xl font-semibold tabular-nums" data-testid="bill-pay-total">
                {money(fromPaise(payTotalPaise))}
              </p>
            </div>
            <BigButton onClick={save} disabled={!canSave} busy={pending} testId="bill-save">
              {pending ? b.payment.pending : b.payment.submit}
              {!pending && <Icon name="check" className="h-5 w-5" />}
            </BigButton>
          </BottomBar>
        </>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Step 1: shop                                                       */
/* ------------------------------------------------------------------ */

function ShopStep({
  b,
  clearLabel,
  shops,
  selectedId,
  money,
  onChoose,
}: {
  b: B;
  clearLabel: string;
  shops: BillShop[];
  selectedId: string | null;
  money: (v: string) => string;
  onChoose: (id: string) => void;
}) {
  const [query, setQuery] = useState("");
  const filtered = query.trim() ? shops.filter((s) => matches(`${s.firmName} ${s.ownerName} ${s.mobile} ${s.address}`, query)) : shops;

  return (
    <section aria-labelledby="bill-shop-title" className="flex flex-col gap-4">
      <h2 id="bill-shop-title" className="text-2xl">
        {b.shop.title}
      </h2>
      {shops.length === 0 ? (
        <Empty text={b.shop.empty} />
      ) : (
        <>
          <BigSearch value={query} onChange={setQuery} placeholder={b.shop.search} clearLabel={clearLabel} testId="bill-shop-search" />
          {filtered.length === 0 ? (
            <Empty text={b.shop.noResults} hint={b.shop.noResultsHint} />
          ) : (
            <ul className="flex flex-col gap-2.5" data-testid="bill-shop-list">
              {filtered.map((s) => {
                const owes = Number(s.balance);
                return (
                  <li key={s.id}>
                    <button
                      type="button"
                      onClick={() => onChoose(s.id)}
                      aria-pressed={s.id === selectedId}
                      className="flex w-full items-center gap-3 rounded-2xl border border-accent-strong/60 bg-surface/80 p-4 text-left shadow-sm transition active:scale-[0.99] hover:border-foreground/40 aria-pressed:border-brand aria-pressed:ring-2 aria-pressed:ring-brand/30"
                    >
                      <span aria-hidden className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent/70 text-brand sm:h-12 sm:w-12">
                        <Icon name="shop" className="h-5 w-5 sm:h-6 sm:w-6" />
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="text-lg font-semibold leading-snug">{s.firmName}</span>
                        <span className="text-sm text-muted">
                          {s.ownerName} · <span className="tabular-nums">{s.mobile}</span>
                        </span>
                        <span className="line-clamp-1 text-xs text-muted">{s.address}</span>
                        {owes !== 0 && (
                          <span
                            className={`mt-1 self-start rounded-full px-2.5 py-0.5 text-xs font-medium ${owes > 0 ? "bg-amber-100 text-amber-900" : "bg-accent text-foreground"}`}
                          >
                            {owes > 0 ? fill(b.shop.owes, { amount: money(s.balance) }) : fill(b.shop.advance, { amount: money(String(-owes)) })}
                          </span>
                        )}
                      </span>
                      <Icon name="arrowRight" className="h-5 w-5 shrink-0 text-muted" />
                    </button>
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

function ChosenShop({ b, shop, money, onChange }: { b: B; shop: BillShop; money: (v: string) => string; onChange: () => void }) {
  const owes = Number(shop.balance);
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-accent/50 p-3" data-testid="bill-chosen-shop">
      <span aria-hidden className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-background text-brand">
        <Icon name="shop" className="h-5 w-5" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">{shop.firmName}</p>
        <p className="truncate text-xs text-muted">
          {shop.ownerName}
          {owes > 0 && ` · ${fill(b.shop.owes, { amount: money(shop.balance) })}`}
        </p>
      </div>
      <button type="button" onClick={onChange} className="h-10 shrink-0 rounded-xl bg-background px-3 text-sm font-medium transition hover:bg-surface">
        {b.change}
      </button>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Step 2: products                                                   */
/* ------------------------------------------------------------------ */

function ProductStep({
  b,
  clearLabel,
  products,
  qty,
  money,
  unitLabel,
  sizeUnits,
  onAdd,
  onStep,
  onType,
  onRemove,
}: {
  b: B;
  clearLabel: string;
  products: BillProduct[];
  qty: Record<string, string>;
  money: (v: string) => string;
  unitLabel: (p: BillProduct) => string | null;
  sizeUnits: D["products"]["sizeUnits"];
  onAdd: (id: string) => void;
  onStep: (id: string, delta: number) => void;
  onType: (id: string, value: string) => void;
  onRemove: (id: string) => void;
}) {
  const uid = useId();
  const [query, setQuery] = useState("");
  const filtered = query.trim() ? products.filter((p) => matches(p.name, query)) : products;

  return (
    <section aria-labelledby="bill-products-title" className="flex flex-col gap-4">
      <h2 id="bill-products-title" className="text-2xl">
        {b.products.title}
      </h2>
      {products.length === 0 ? (
        <Empty text={b.products.empty} />
      ) : (
        <>
          {products.length > 6 && <BigSearch value={query} onChange={setQuery} placeholder={b.products.search} clearLabel={clearLabel} testId="bill-product-search" />}
          {filtered.length === 0 ? (
            <Empty text={b.products.noResults} />
          ) : (
            <ul className="flex flex-col gap-2.5" data-testid="bill-product-list">
              {filtered.map((p) => {
                const selected = p.id in qty;
                const n = Number(qty[p.id]) || 0;
                const unit = unitLabel(p);
                const size = `${trimNumber(p.sizeValue)} ${sizeUnits[p.sizeUnit]}`;
                const priceLine = `${money(p.price)}${unit ? ` ${fill(b.products.per, { unit: unit.toLowerCase() })}` : ""}`;
                return (
                  <li
                    key={p.id}
                    data-selected={selected || undefined}
                    className={`rounded-2xl border bg-surface/80 shadow-sm transition ${selected ? "border-brand ring-2 ring-brand/25" : "border-accent-strong/60"}`}
                  >
                    {!selected ? (
                      <button type="button" onClick={() => onAdd(p.id)} className="flex w-full items-center gap-3 p-4 text-left active:scale-[0.99]">
                        <span className="flex min-w-0 flex-1 flex-col">
                          <span className="text-lg font-semibold leading-snug">{p.name}</span>
                          <span className="text-sm text-muted">
                            {size} · <span className="font-medium text-foreground">{priceLine}</span>
                          </span>
                        </span>
                        <span className="flex h-12 shrink-0 items-center gap-1.5 rounded-xl bg-foreground px-4 text-sm font-medium text-background">
                          <Icon name="plus" className="h-5 w-5" />
                          <span className="sr-only sm:not-sr-only">{b.products.tapToAdd}</span>
                        </span>
                      </button>
                    ) : (
                      <div className="flex flex-col gap-3 p-4">
                        <div className="flex items-start gap-3">
                          <div className="flex min-w-0 flex-1 flex-col">
                            <span className="text-lg font-semibold leading-snug">{p.name}</span>
                            <span className="text-sm text-muted">
                              {size} · {priceLine}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => onRemove(p.id)}
                            aria-label={`${b.products.remove}: ${p.name}`}
                            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-muted transition hover:bg-red-50 hover:text-red-700"
                          >
                            <Icon name="x" className="h-5 w-5" />
                          </button>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="flex items-center gap-2" role="group" aria-labelledby={`${uid}-${p.id}-q`}>
                            <span id={`${uid}-${p.id}-q`} className="sr-only">
                              {b.products.qty} {p.name}
                            </span>
                            <StepButton label={b.products.less} icon="minus" onClick={() => onStep(p.id, -1)} />
                            <input
                              type="text"
                              inputMode="numeric"
                              pattern="[0-9]*"
                              value={qty[p.id]}
                              onChange={(e) => onType(p.id, e.target.value)}
                              onFocus={(e) => e.currentTarget.select()}
                              aria-label={`${b.products.qty} ${p.name}`}
                              aria-invalid={n < 1 ? true : undefined}
                              data-testid="bill-qty"
                              className="h-14 w-20 rounded-xl border border-accent-strong/80 bg-background text-center text-2xl font-semibold tabular-nums outline-none focus:border-foreground focus:ring-4 focus:ring-accent/70 aria-invalid:border-red-600"
                            />
                            <StepButton label={b.products.more} icon="plus" onClick={() => onStep(p.id, 1)} />
                            {unit && <span className="text-sm text-muted">{unit}</span>}
                          </div>
                          <span className="text-xl font-semibold tabular-nums">{money(fromPaise(toPaise(p.price) * BigInt(n)))}</span>
                        </div>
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

function StepButton({ label, icon, onClick }: { label: string; icon: IconName; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="flex h-14 w-14 items-center justify-center rounded-xl bg-accent/70 text-foreground transition active:scale-95 hover:bg-accent"
    >
      <Icon name={icon} className="h-6 w-6" />
    </button>
  );
}

/* ------------------------------------------------------------------ */
/* Step 3: payment                                                    */
/* ------------------------------------------------------------------ */

function PaymentStep({
  b,
  money,
  lines,
  unitLabel,
  onDiscount,
  totalPaise,
  payTotalPaise,
  oldBalance,
  owedPaise,
  oldOpen,
  oldAmount,
  oldAddPaise,
  oldError,
  onOldOpen,
  onOldAmount,
  paymentQr,
  payType,
  paidHow,
  paidAmount,
  creditMethod,
  amountError,
  paidPaise,
  duePaise,
  onPayType,
  onPaidHow,
  onPaidAmount,
  onCreditMethod,
  onEditItems,
}: {
  b: B;
  money: (v: string) => string;
  lines: Line[];
  unitLabel: (p: BillProduct) => string | null;
  /** null removes the line's discount; otherwise opens it / changes its type or number. */
  onDiscount: (productId: string, patch: Partial<LineDiscount> | null) => void;
  totalPaise: bigint;
  /** Bill total plus the old balance being collected (= totalPaise without it). */
  payTotalPaise: bigint;
  oldBalance: string;
  /** What the shop owed before this bill (0 when nothing). */
  owedPaise: bigint;
  oldOpen: boolean;
  oldAmount: string;
  /** null = the typed old-balance amount isn't valid. */
  oldAddPaise: bigint | null;
  oldError: string | null;
  onOldOpen: (open: boolean) => void;
  onOldAmount: (v: string) => void;
  paymentQr: string | null;
  payType: BillPayType | null;
  paidHow: BillPaidHow | null;
  paidAmount: string;
  creditMethod: BillMoneyMethod;
  amountError: string | null;
  paidPaise: bigint | null;
  duePaise: bigint | null;
  onPayType: (v: BillPayType) => void;
  onPaidHow: (v: BillPaidHow) => void;
  onPaidAmount: (v: string) => void;
  onCreditMethod: (v: BillMoneyMethod) => void;
  onEditItems: () => void;
}) {
  const uid = useId();
  const p = b.payment;
  const total = fromPaise(totalPaise);
  const payTotal = fromPaise(payTotalPaise);
  const showAmount = payType === "credit" || (payType && paidHow === "part");
  const oldPaise = isMoney(oldBalance.replace("-", "")) ? toPaise(oldBalance) : BigInt(0);
  const paidTyped = isMoney(cleanMoney(paidAmount)) ? toPaise(cleanMoney(paidAmount)) : BigInt(0);
  // The QR shows as soon as "Online" is picked (or credit with part paid online).
  // Amount: the full total until they choose "part", then what they type.
  const showQr = payType === "online" || (payType === "credit" && creditMethod === "online" && paidTyped > BigInt(0));
  const qrPaise = payType === "online" && paidHow !== "part" ? payTotalPaise : paidPaise !== null && paidPaise > BigInt(0) ? paidPaise : null;

  return (
    <section aria-labelledby="bill-payment-title" className="flex flex-col gap-5">
      {/* One card per product, each with its own discount */}
      <ul className="flex flex-col gap-3" data-testid="bill-summary">
        {lines.map((line) => (
          <LineCard key={line.product.id} b={b} money={money} line={line} unit={unitLabel(line.product)} onDiscount={(v) => onDiscount(line.product.id, v)} />
        ))}
      </ul>

      {/* Bill total */}
      <div className="rounded-2xl border border-accent-strong/60 bg-surface/80 p-4 shadow-sm">
        <div className="flex items-center justify-between">
          <button type="button" onClick={onEditItems} className="text-sm font-medium text-brand underline-offset-2 hover:underline">
            {b.change}
          </button>
          <span className="flex items-baseline gap-2">
            <span className="text-sm text-muted">{p.billTotal}</span>
            <span className="text-2xl font-semibold tabular-nums">{money(total)}</span>
          </span>
        </div>

        {/* + Old balance: collect some of what the shop owed before, with this bill. */}
        {owedPaise > BigInt(0) && !oldOpen && (
          <div className="mt-2 flex justify-end">
            <button
              type="button"
              onClick={() => onOldOpen(true)}
              data-testid="bill-old-add"
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-accent-strong/80 bg-surface px-3 text-sm font-medium text-brand transition hover:bg-accent/50 focus-visible:outline-2 focus-visible:outline-accent-strong"
            >
              <Icon name="plus" className="h-4 w-4" />
              {p.oldAdd}
            </button>
          </div>
        )}
        {oldOpen && (
          <div className="mt-3 flex flex-col gap-2 border-t border-foreground/10 pt-3" data-testid="bill-old-balance">
            <div className="flex items-center justify-between gap-3">
              <label htmlFor={`${uid}-old`} className="text-sm font-medium">
                {p.oldAmount}
              </label>
              <button
                type="button"
                onClick={() => onOldOpen(false)}
                aria-label={p.oldRemove}
                title={p.oldRemove}
                className="flex h-8 w-8 items-center justify-center rounded-full text-muted transition hover:bg-accent/60 hover:text-foreground"
              >
                <Icon name="x" className="h-4 w-4" />
              </button>
            </div>
            <div className="flex items-center gap-2">
              <div className="relative min-w-0 flex-1">
                <span aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-lg text-muted">
                  ₹
                </span>
                <input
                  id={`${uid}-old`}
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  autoFocus
                  value={oldAmount}
                  onChange={(e) => onOldAmount(e.target.value.replace(/[^\d.,]/g, ""))}
                  placeholder="0"
                  aria-invalid={oldError ? true : undefined}
                  aria-describedby={`${uid}-old-hint`}
                  data-testid="bill-old-amount"
                  className="h-12 w-full rounded-xl border border-accent-strong/80 bg-surface pl-8 pr-3 text-xl font-semibold tabular-nums outline-none transition focus:border-foreground focus:ring-4 focus:ring-accent/70 aria-invalid:border-red-600"
                />
              </div>
              <button
                type="button"
                onClick={() => onOldAmount(fromPaise(owedPaise))}
                data-testid="bill-old-all"
                className="h-12 shrink-0 rounded-xl bg-accent/70 px-3 text-sm font-medium transition hover:bg-accent"
              >
                {fill(p.oldAll, { amount: money(fromPaise(owedPaise)) })}
              </button>
            </div>
            <p id={`${uid}-old-hint`} className={`text-sm ${oldError ? "text-red-700" : "text-muted"}`} role={oldError ? "alert" : undefined}>
              {oldError ?? fill(p.oldOwes, { amount: money(fromPaise(owedPaise)) })}
            </p>
            {oldAddPaise !== null && oldAddPaise > BigInt(0) && (
              <div className="flex items-center justify-between border-t border-foreground/10 pt-3" data-testid="bill-new-total">
                <span className="text-base font-semibold">{p.newTotal}</span>
                <span className="text-2xl font-semibold tabular-nums">{money(payTotal)}</span>
              </div>
            )}
          </div>
        )}
      </div>

      <h2 id="bill-payment-title" className="text-2xl">
        {p.title}
      </h2>

      {/* Cash / Online / Credit */}
      <div role="radiogroup" aria-labelledby="bill-payment-title" className="grid grid-cols-3 gap-2.5" data-testid="bill-pay-type">
        {(
          [
            { v: "cash", icon: "cash" },
            { v: "online", icon: "qr" },
            { v: "credit", icon: "clock" },
          ] as const
        ).map(({ v, icon }) => (
          <ChoiceTile key={v} checked={payType === v} onClick={() => onPayType(v)} icon={icon} title={p.types[v]} hint={p.typeHints[v]} />
        ))}
      </div>

      {/* Full / part (cash and online) */}
      {payType && payType !== "credit" && (
        <div className="flex flex-col gap-2.5">
          <p id={`${uid}-how`} className="text-lg font-medium">
            {p.howMuch}
          </p>
          <div role="radiogroup" aria-labelledby={`${uid}-how`} className="grid grid-cols-2 gap-2.5" data-testid="bill-paid-how">
            <ChoiceTile checked={paidHow === "full"} onClick={() => onPaidHow("full")} icon="check" title={p.full} hint={fill(p.fullHint, { amount: money(payTotal) })} />
            <ChoiceTile checked={paidHow === "part"} onClick={() => onPaidHow("part")} icon="wallet" title={p.part} hint={p.partHint} />
          </div>
        </div>
      )}

      {/* Amount paid now */}
      {showAmount && (
        <div className="flex flex-col gap-2">
          <label htmlFor={`${uid}-amount`} className="text-lg font-medium">
            {payType === "credit" ? p.paidNowCredit : p.paidNow}
          </label>
          <div className="relative">
            <span aria-hidden className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-2xl text-muted">
              ₹
            </span>
            <input
              id={`${uid}-amount`}
              type="text"
              inputMode="decimal"
              autoComplete="off"
              value={paidAmount}
              onChange={(e) => onPaidAmount(e.target.value.replace(/[^\d.,]/g, ""))}
              placeholder="0"
              aria-invalid={amountError ? true : undefined}
              aria-describedby={amountError ? `${uid}-amount-error` : undefined}
              data-testid="bill-paid-amount"
              className="h-16 w-full rounded-2xl border border-accent-strong/80 bg-surface/80 pl-11 pr-4 text-3xl font-semibold tabular-nums outline-none transition focus:border-foreground focus:ring-4 focus:ring-accent/70 aria-invalid:border-red-600"
            />
          </div>
          {amountError && (
            <p id={`${uid}-amount-error`} role="alert" className="text-base text-red-700">
              {amountError}
            </p>
          )}
          {payType === "credit" && paidTyped > BigInt(0) && (
            <div className="flex flex-col gap-2">
              <p id={`${uid}-cm`} className="text-sm font-medium">
                {p.paidBy}
              </p>
              <div role="radiogroup" aria-labelledby={`${uid}-cm`} className="grid grid-cols-2 gap-2.5">
                <ChoiceTile small checked={creditMethod === "cash"} onClick={() => onCreditMethod("cash")} icon="cash" title={p.types.cash} />
                <ChoiceTile small checked={creditMethod === "online"} onClick={() => onCreditMethod("online")} icon="qr" title={p.types.online} />
              </div>
            </div>
          )}
        </div>
      )}

      {/* Payment QR with the amount to pay */}
      {showQr && (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-accent-strong/60 bg-surface/80 p-4 text-center shadow-sm" data-testid="bill-payment-qr">
          {paymentQr ? (
            <>
              <p className="text-base font-medium">{p.qrTitle}</p>
              {/* eslint-disable-next-line @next/next/no-img-element -- data: URL from Profile */}
              <img src={paymentQr} alt={p.types.online} className="h-60 w-60 max-w-full rounded-2xl border border-foreground/10 bg-white object-contain p-2" />
              <div className="flex flex-col items-center">
                <span className="text-sm text-muted">{p.qrAmount}</span>
                {qrPaise !== null ? (
                  <span className="text-3xl font-semibold tabular-nums text-brand" data-testid="bill-payment-qr-amount">
                    {money(fromPaise(qrPaise))}
                  </span>
                ) : (
                  <span className="text-base text-muted">{p.qrEnterAmount}</span>
                )}
              </div>
            </>
          ) : (
            <p className="text-sm text-muted">{p.qrMissing}</p>
          )}
        </div>
      )}

      {/* Result */}
      {paidPaise !== null && duePaise !== null && (
        <dl className="grid grid-cols-2 gap-2.5" data-testid="bill-payment-result">
          <Stat label={b.done.paid} value={money(fromPaise(paidPaise))} tone="good" />
          <Stat label={p.balance} value={money(fromPaise(duePaise))} tone={duePaise > BigInt(0) ? "warn" : "plain"} />
          {/* What the shop owes after this: old balance + bill − everything paid now. */}
          {oldPaise !== BigInt(0) && (
            <>
              <Stat label={p.oldBalance} value={money(oldBalance)} tone="plain" />
              <Stat
                label={p.newBalance}
                value={money(fromPaise(oldPaise + totalPaise - paidPaise))}
                tone={oldPaise + totalPaise - paidPaise > BigInt(0) ? "warn" : "plain"}
              />
            </>
          )}
        </dl>
      )}
    </section>
  );
}

/** One product on the payment screen: what it costs, and an optional discount taken off it. */
function LineCard({
  b,
  money,
  line,
  unit,
  onDiscount,
}: {
  b: B;
  money: (v: string) => string;
  line: Line;
  unit: string | null;
  onDiscount: (patch: Partial<LineDiscount> | null) => void;
}) {
  const uid = useId();
  const p = b.payment;
  const { product, quantity, discount, grossPaise, offPaise } = line;
  const invalid = offPaise === null;
  const off = offPaise ?? BigInt(0);

  return (
    <li className="rounded-2xl border border-accent-strong/60 bg-surface/80 p-4 shadow-sm" data-testid="bill-line">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-medium">{product.name}</p>
          <p className="text-sm text-muted">
            {quantity}
            {unit ? ` ${unit.toLowerCase()}` : ""} × {money(product.price)}
          </p>
        </div>
        <div className="shrink-0 text-right">
          {off > BigInt(0) && <p className="text-sm text-muted tabular-nums line-through">{money(fromPaise(grossPaise))}</p>}
          <p className="text-lg font-semibold tabular-nums" data-testid="bill-line-total">
            {money(fromPaise(grossPaise - off))}
          </p>
        </div>
      </div>

      {!discount ? (
        <div className="mt-2 flex justify-end">
          <button
            type="button"
            onClick={() => onDiscount({})}
            data-testid="bill-discount-add"
            className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-brand transition hover:bg-accent/50 focus-visible:outline-2 focus-visible:outline-accent-strong"
          >
            <Icon name="plus" className="h-4 w-4" />
            {p.discountAdd}
          </button>
        </div>
      ) : (
        <div className="mt-3 flex flex-col items-end gap-1.5" data-testid="bill-discount">
          <div className="flex flex-wrap items-center justify-end gap-2">
            {/* How the discount is counted */}
            <div role="radiogroup" aria-label={p.discountAdd} className="flex rounded-lg bg-accent/50 p-0.5" data-testid="bill-discount-type">
              {BILL_DISCOUNT_TYPES.map((t) => (
                <button
                  key={t}
                  type="button"
                  role="radio"
                  aria-checked={discount.type === t}
                  onClick={() => onDiscount({ type: t })}
                  className={`h-8 rounded-md px-2.5 text-sm font-medium transition ${
                    discount.type === t ? "bg-surface text-foreground shadow-sm" : "text-muted hover:text-foreground"
                  }`}
                >
                  {p.discountTypes[t]}
                </button>
              ))}
            </div>
            <div className="relative">
              <span aria-hidden className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-sm text-muted">
                {discount.type === "percent" ? "%" : "₹"}
              </span>
              <input
                id={`${uid}-discount`}
                type="text"
                inputMode="decimal"
                autoComplete="off"
                autoFocus
                value={discount.value}
                onChange={(e) => onDiscount({ value: e.target.value })}
                placeholder="0"
                aria-label={`${p.discountAdd} (${p.discountTypes[discount.type]})`}
                aria-invalid={invalid ? true : undefined}
                aria-describedby={`${uid}-discount-hint`}
                data-testid="bill-discount-amount"
                className="h-10 w-28 rounded-lg border border-accent-strong/60 bg-surface pl-7 pr-2 text-base tabular-nums outline-none transition focus:border-foreground/60 focus:ring-2 focus:ring-accent/60 aria-invalid:border-red-600"
              />
            </div>
            <button
              type="button"
              onClick={() => onDiscount(null)}
              aria-label={p.discountRemove}
              title={p.discountRemove}
              className="flex h-8 w-8 items-center justify-center rounded-full text-muted transition hover:bg-accent/60 hover:text-foreground"
            >
              <Icon name="x" className="h-4 w-4" />
            </button>
          </div>
          {/* What it comes to, so ₹ / unit and % are easy to check */}
          <p id={`${uid}-discount-hint`} className={`text-sm ${invalid ? "text-red-700" : "text-muted"}`} role={invalid ? "alert" : undefined}>
            {invalid ? b.errors.discount : off > BigInt(0) ? fill(p.discountOff, { amount: money(fromPaise(off)) }) : null}
          </p>
        </div>
      )}
    </li>
  );
}

function ChoiceTile({
  checked,
  onClick,
  icon,
  title,
  hint,
  small,
}: {
  checked: boolean;
  onClick: () => void;
  icon: IconName;
  title: string;
  hint?: string;
  small?: boolean;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={checked}
      onClick={onClick}
      className={`flex flex-col items-center justify-center gap-1.5 rounded-2xl border-2 px-2 text-center transition active:scale-[0.98] ${
        small ? "min-h-14 flex-row py-2" : "min-h-28 py-3"
      } ${checked ? "border-foreground bg-foreground text-background shadow-[0_10px_24px_-14px_rgba(31,58,43,0.8)]" : "border-accent-strong/60 bg-surface/80 hover:border-foreground/40"}`}
    >
      <Icon name={icon} className={small ? "h-5 w-5" : "h-7 w-7"} />
      <span className={`font-semibold leading-tight ${small ? "text-base" : "text-base sm:text-lg"}`}>{title}</span>
      {hint && <span className={`text-xs leading-snug ${checked ? "text-background/80" : "text-muted"}`}>{hint}</span>}
    </button>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone: "good" | "warn" | "plain" }) {
  const toneClass = tone === "good" ? "bg-accent/60" : tone === "warn" ? "bg-amber-50 text-amber-950" : "bg-foreground/5";
  return (
    <div className={`flex flex-col gap-0.5 rounded-2xl px-4 py-3 ${toneClass}`}>
      <dt className="text-xs">{label}</dt>
      <dd className="text-xl font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Done                                                               */
/* ------------------------------------------------------------------ */

function DoneScreen({ b, done, money, onAgain }: { b: B; done: Done; money: (v: string) => string; onAgain: () => void }) {
  const due = Number(done.due) > 0;
  return (
    <section aria-labelledby="bill-done-title" className="mx-auto flex w-full max-w-md flex-col items-center gap-6 py-6 text-center" data-testid="bill-done">
      <span aria-hidden className="flex h-20 w-20 items-center justify-center rounded-full bg-brand text-background shadow-[0_16px_40px_-16px_rgba(47,125,82,0.9)]">
        <Icon name="check" className="h-10 w-10" />
      </span>
      <div>
        <h1 id="bill-done-title" className="text-4xl">
          {b.done.title}
        </h1>
        <p className="mt-1 text-lg text-muted">
          {fill(b.done.number, { number: done.number })} · {done.shopName}
        </p>
        {/* Only when the receipt couldn't be read back after saving. */}
        <p className="mt-3 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-950">{b.receipt.missing}</p>
      </div>
      <dl className="grid w-full grid-cols-1 gap-2.5 text-left">
        <Stat label={b.done.total} value={money(done.total)} tone="plain" />
        <div className="grid grid-cols-2 gap-2.5">
          <Stat label={b.done.paid} value={money(done.paid)} tone="good" />
          <Stat label={b.done.due} value={money(done.due)} tone={due ? "warn" : "plain"} />
        </div>
        {Number(done.oldPaid) > 0 && <Stat label={b.receipt.oldPaid} value={money(done.oldPaid)} tone="good" />}
      </dl>
      <div className="flex w-full flex-col gap-2.5">
        <button
          type="button"
          onClick={onAgain}
          data-testid="bill-again"
          className="flex h-14 w-full items-center justify-center gap-2 rounded-full bg-foreground text-lg font-medium text-background shadow-[0_8px_30px_-10px_rgba(31,58,43,0.5)] transition active:scale-[0.99]"
        >
          <Icon name="receipt" className="h-5 w-5" />
          {b.done.newBill}
        </button>
        <Link href="/dashboard" className="flex h-14 w-full items-center justify-center rounded-full border border-accent-strong/70 bg-surface/70 text-lg font-medium transition hover:bg-accent/50">
          {b.done.home}
        </Link>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Shared bits                                                        */
/* ------------------------------------------------------------------ */

function BigSearch({
  value,
  onChange,
  placeholder,
  clearLabel,
  testId,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  clearLabel: string;
  testId: string;
}) {
  return (
    <div className="relative">
      <svg aria-hidden viewBox="0 0 24 24" className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        <circle cx="11" cy="11" r="6.5" />
        <path d="M16 16l4 4" />
      </svg>
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => e.key === "Escape" && onChange("")}
        placeholder={placeholder}
        aria-label={placeholder}
        enterKeyHint="search"
        data-testid={testId}
        className="h-14 w-full rounded-2xl border border-accent-strong/80 bg-surface/80 pl-12 pr-12 text-lg shadow-sm outline-none transition placeholder:text-base placeholder:text-muted focus:border-foreground focus:ring-4 focus:ring-accent/70 [&::-webkit-search-cancel-button]:hidden"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange("")}
          aria-label={clearLabel}
          className="absolute right-2 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-xl text-muted transition hover:bg-accent/60"
        >
          <Icon name="x" className="h-5 w-5" />
        </button>
      )}
    </div>
  );
}

function Empty({ text, hint }: { text: string; hint?: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-foreground/20 px-6 py-10 text-center">
      <p className="text-lg font-medium">{text}</p>
      {hint && <p className="mt-1 text-sm text-muted">{hint}</p>}
    </div>
  );
}

/** Sticky footer with the running total and the one next action. Sits above the phone's home bar. */
function BottomBar({ children }: { children: ReactNode }) {
  return (
    <div className="sticky bottom-0 z-10 -mx-4 -mb-6 mt-2 border-t border-foreground/10 bg-background/95 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur sm:mx-0 sm:mb-0 sm:rounded-2xl sm:border sm:shadow-[0_-8px_30px_-20px_rgba(31,58,43,0.5)]">
      <div className="flex items-center gap-3">{children}</div>
    </div>
  );
}

function BigButton({
  children,
  onClick,
  disabled,
  busy,
  testId,
}: {
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  busy?: boolean;
  testId?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-busy={busy || undefined}
      data-testid={testId}
      className="flex h-14 shrink-0 items-center justify-center gap-2 rounded-full bg-foreground px-7 text-lg font-medium text-background shadow-[0_8px_30px_-10px_rgba(31,58,43,0.5)] transition active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 aria-busy:cursor-wait"
    >
      {busy && <InlineLoader className="text-xl" />}
      {children}
    </button>
  );
}
