"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import type { BillReceipt } from "@/lib/bill-receipt-data";
import type { Dictionary } from "@/i18n/dictionaries";
import { fill } from "@/lib/format";
import { Icon } from "../_components/section";
import { StatusBadge } from "../deliveries/status-badge";
import { buildReceiptView, drawReceiptImage, readFonts, receiptMessage, type ReceiptView } from "./receipt";

type D = Dictionary["dashboard"];

/**
 * The receipt, and buttons to send it to the shop. Two uses:
 *   - "Bill saved" right after making a bill (`onAgain` set: Make another bill)
 *   - "View bill" from a Deliveries row (`backHref` set: back to the list)
 *
 *   Share bill        the phone's share sheet with the receipt image AND the
 *                     full bill as text (WhatsApp, SMS, Gmail, …)
 *   Send on WhatsApp  image + text as its caption (share sheet on phones; on
 *                     desktop the image is copied and the shop's chat opens
 *                     with the text typed in, ready to paste), text only as a
 *                     last resort (wa.me can't attach images)
 *   Download image    saves the PNG
 *
 * The image is drawn as soon as the screen opens, so a tap on Share opens the
 * share sheet right away (Safari refuses to share after a long wait).
 */
export function BillReceiptScreen({
  d,
  locale,
  receipt,
  shopMobile,
  onAgain,
  backHref,
  backLabel,
}: {
  d: D;
  locale: string;
  receipt: BillReceipt;
  shopMobile: string;
  onAgain?: () => void;
  backHref?: string;
  /** Text of the back link; defaults to "All deliveries". */
  backLabel?: string;
}) {
  const t = d.bill.receipt;
  const view = useMemo(() => buildReceiptView(receipt, d, locale), [receipt, d, locale]);
  const message = useMemo(() => receiptMessage(view), [view]);
  const cardRef = useRef<HTMLElement>(null);
  const serifRef = useRef<HTMLParagraphElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [status, setStatus] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  // Draw the shareable image once, in the page's own fonts.
  useEffect(() => {
    let cancelled = false;
    drawReceiptImage(view, readFonts(cardRef.current, serifRef.current))
      .then((blob) => !cancelled && setFile(new File([blob], view.fileName, { type: "image/png" })))
      .catch((err) => console.error("receipt image failed", err));
    return () => {
      cancelled = true;
    };
  }, [view]);

  const whatsappHref = `https://wa.me/${shopMobile.replace(/\D/g, "")}?text=${encodeURIComponent(message)}`;

  function download() {
    if (!file) return;
    const url = URL.createObjectURL(file);
    const a = document.createElement("a");
    a.href = url;
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }

  /**
   * WhatsApp: the receipt image with the whole bill as its caption.
   *   Phones   share sheet with image + text (pick WhatsApp → the chat)
   *   Desktop  copy the image, open the chat with the text typed in; pasting
   *            the image there turns the typed text into its caption
   *   Neither  the text alone (wa.me can't attach files)
   */
  async function sendWhatsApp(e: React.MouseEvent<HTMLAnchorElement>) {
    setStatus(null);
    if (file && navigator.canShare?.({ files: [file] })) {
      e.preventDefault();
      await share();
      return;
    }
    if (file && typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
      e.preventDefault();
      // Open the tab first, inside the click, so pop-up blockers allow it.
      // (No "noopener" feature: with it window.open always returns null.)
      const tab = window.open(whatsappHref, "_blank");
      if (tab) tab.opener = null;
      try {
        await navigator.clipboard.write([new ClipboardItem({ "image/png": file })]);
        setStatus({ tone: "ok", text: t.imageCopied });
      } catch (err) {
        console.error("copy image failed", err);
        download();
      }
      if (!tab) window.location.href = whatsappHref;
    }
    // Otherwise the link opens as usual (text only).
  }

  async function share() {
    setStatus(null);
    const title = `${view.business} · ${d.bill.receipt.billNo} #${view.number}`;
    try {
      if (file && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], text: message, title });
      } else if (navigator.share) {
        // This browser can share text but not files: send the text, save the image.
        download();
        await navigator.share({ text: message, title });
      } else {
        download();
        window.open(whatsappHref, "_blank", "noopener");
        return;
      }
      setStatus({ tone: "ok", text: t.shared });
    } catch (err) {
      // Closing the share sheet isn't an error.
      if ((err as { name?: string })?.name === "AbortError") return;
      console.error("share failed", err);
      setStatus({ tone: "error", text: t.shareFailed });
    }
  }

  return (
    <section aria-labelledby="bill-done-title" className="mx-auto flex w-full max-w-lg flex-col gap-5 pb-4" data-testid="bill-done">
      {backHref ? (
        <header className="flex flex-col gap-3">
          <Link href={backHref} className="inline-flex items-center gap-1.5 self-start rounded-full py-1 text-sm text-muted transition hover:text-foreground">
            <Icon name="arrowLeft" className="h-4 w-4" />
            {backLabel ?? t.back}
          </Link>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <h1 id="bill-done-title" className="text-3xl leading-tight sm:text-4xl">
                {fill(t.title, { number: view.number })}
              </h1>
              <p className="break-words text-muted">{receipt.shop.firmName}</p>
            </div>
            <StatusBadge status={receipt.status} label={d.deliveries.statuses[receipt.status]} />
          </div>
        </header>
      ) : (
        <header className="flex items-center gap-3">
          <span aria-hidden className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-brand text-background shadow-[0_12px_30px_-14px_rgba(47,125,82,0.9)]">
            <Icon name="check" className="h-6 w-6" />
          </span>
          <div className="min-w-0">
            <h1 id="bill-done-title" className="text-3xl leading-tight">
              {d.bill.done.title}
            </h1>
            <p className="break-words text-muted">
              #{view.number} · {receipt.shop.firmName}
            </p>
          </div>
        </header>
      )}

      <ReceiptCard view={view} cardRef={cardRef} serifRef={serifRef} />

      {/* Actions */}
      <div className="flex flex-col gap-2.5">
        <button
          type="button"
          onClick={share}
          data-testid="bill-share"
          className="flex h-14 w-full items-center justify-center gap-2 rounded-full bg-foreground text-lg font-medium text-background shadow-[0_8px_30px_-10px_rgba(31,58,43,0.5)] transition active:scale-[0.99]"
        >
          <ShareIcon />
          {t.share}
        </button>
        <div className="grid grid-cols-2 gap-2.5">
          <a
            href={whatsappHref}
            target="_blank"
            rel="noopener noreferrer"
            onClick={sendWhatsApp}
            data-testid="bill-whatsapp"
            className="flex h-12 items-center justify-center gap-2 rounded-full border border-accent-strong/70 bg-surface/70 text-base font-medium transition hover:bg-accent/50"
          >
            <WhatsAppIcon />
            {t.whatsapp}
          </a>
          <button
            type="button"
            onClick={download}
            disabled={!file}
            aria-busy={!file || undefined}
            data-testid="bill-download"
            className="flex h-12 items-center justify-center gap-2 rounded-full border border-accent-strong/70 bg-surface/70 text-base font-medium transition hover:bg-accent/50 disabled:opacity-50"
          >
            <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 4v11M7 10l5 5 5-5M5 20h14" />
            </svg>
            {file ? t.download : t.preparing}
          </button>
        </div>
        {status && (
          <p role="status" className={`rounded-2xl px-4 py-3 text-sm ${status.tone === "ok" ? "bg-accent/60" : "bg-amber-50 text-amber-950"}`}>
            {status.text}
          </p>
        )}
        {onAgain && (
          <>
            <button
              type="button"
              onClick={onAgain}
              data-testid="bill-again"
              className="mt-2 flex h-12 w-full items-center justify-center gap-2 rounded-full text-base font-medium text-foreground transition hover:bg-accent/50"
            >
              <Icon name="receipt" className="h-5 w-5" />
              {d.bill.done.newBill}
            </button>
            <Link href="/dashboard" className="flex h-12 w-full items-center justify-center rounded-full text-base font-medium text-muted transition hover:bg-accent/50">
              {d.bill.done.home}
            </Link>
          </>
        )}
      </div>
    </section>
  );
}

/** The receipt as it looks in the shared image. */
function ReceiptCard({
  view: v,
  cardRef,
  serifRef,
}: {
  view: ReceiptView;
  cardRef: React.RefObject<HTMLElement | null>;
  serifRef: React.RefObject<HTMLParagraphElement | null>;
}) {
  const due = v.balance?.tone === "due";
  return (
    <article
      ref={cardRef}
      data-testid="bill-receipt"
      className="overflow-hidden rounded-3xl border border-accent-strong/60 bg-background shadow-[0_24px_60px_-30px_rgba(31,58,43,0.55)]"
    >
      {/* Business */}
      <div className="flex items-start justify-between gap-4 bg-foreground px-5 py-5 text-background sm:px-6">
        <div className="min-w-0">
          <p ref={serifRef} className="font-serif text-3xl leading-tight">
            {v.business}
          </p>
          {v.storeLines.map((l) => (
            <p key={l} className="mt-1 text-sm text-background/75">
              {l}
            </p>
          ))}
        </div>
        <div className="shrink-0 text-right">
          <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.18em] text-accent-strong">{v.heading}</p>
          <p className="font-serif text-3xl">#{v.number}</p>
        </div>
      </div>

      <div className="flex flex-col gap-5 px-5 py-5 sm:px-6">
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
          {v.meta.map((m) => (
            <div key={m.label} className="min-w-0">
              <dt className="text-[0.6875rem] font-semibold uppercase tracking-[0.14em] text-muted">{m.label}</dt>
              {/* Wraps instead of truncating, so the time is never cut off on a phone. */}
              <dd className="break-words font-semibold leading-snug">{m.value}</dd>
            </div>
          ))}
        </dl>

        {v.notice && (
          <p
            data-testid="bill-receipt-notice"
            className={`-mt-1 rounded-2xl px-4 py-3 text-sm font-medium ${v.notice.tone === "warn" ? "bg-amber-50 text-amber-900" : "bg-foreground/5 text-muted"}`}
          >
            {v.notice.text}
          </p>
        )}

        <div className="border-t border-foreground/10 pt-4">
          <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.14em] text-brand">{v.billTo.label}</p>
          <p className="mt-1 text-xl font-semibold">{v.billTo.name}</p>
          {v.billTo.lines.map((l) => (
            <p key={l} className="text-sm text-muted">
              {l}
            </p>
          ))}
        </div>

        {/* Items */}
        <div>
          <div className="flex justify-between rounded-xl bg-accent/70 px-3 py-2 text-[0.6875rem] font-bold uppercase tracking-[0.12em]">
            <span>
              {v.columns.item} ({v.columns.qty} × {v.columns.rate})
            </span>
            <span>{v.columns.amount}</span>
          </div>
          <ol className="divide-y divide-dashed divide-foreground/15">
            {v.items.map((it, i) => (
              <li key={i} className="flex items-start justify-between gap-3 px-1 py-3">
                <div className="min-w-0">
                  <p className="font-semibold">
                    {i + 1}. {it.name}
                  </p>
                  <p className="text-sm text-muted">
                    {it.qty} × {it.rate}
                    {it.discount && <> · {it.discount}</>}
                    {it.detail && <> · {it.detail}</>}
                  </p>
                </div>
                <p className="shrink-0 font-semibold tabular-nums">{it.amount}</p>
              </li>
            ))}
          </ol>
          <p className="border-t border-foreground/10 px-1 pt-2 text-xs text-muted">{v.count}</p>
        </div>

        {/* Totals */}
        <dl className="flex flex-col gap-2">
          <div className="flex items-baseline justify-between gap-3">
            <dt className="text-lg font-semibold">{v.total.label}</dt>
            <dd className="font-serif text-3xl tabular-nums">{v.total.value}</dd>
          </div>
          {v.rows.map((r) => (
            <div key={r.label} className="flex items-baseline justify-between gap-3 text-sm">
              <dt className="text-muted">
                {r.label}
                {r.hint && <span className="block text-xs text-brand">{r.hint}</span>}
              </dt>
              <dd className="font-semibold tabular-nums">{r.value}</dd>
            </div>
          ))}
          {v.balance && (
            <div
              data-testid="bill-receipt-balance"
              className={`mt-1 flex items-center justify-between gap-3 rounded-2xl px-4 py-3 ${due ? "bg-amber-50 text-amber-900" : "bg-accent/70"}`}
            >
              <dt className="font-semibold">{v.balance.label}</dt>
              <dd className="font-serif text-2xl tabular-nums">{v.balance.value}</dd>
            </div>
          )}
        </dl>

        {v.notes && (
          <div>
            <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.14em] text-muted">{v.notes.label}</p>
            <p className="mt-1 whitespace-pre-line text-sm">{v.notes.text}</p>
          </div>
        )}

        {v.qr && (
          <figure className="flex flex-col items-center gap-2">
            {/* A data: URL from the business profile; next/image adds nothing here. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={v.qr.src} alt={v.qr.label} className="h-44 w-44 rounded-2xl border border-foreground/10 bg-white object-contain p-2" />
            <figcaption className="text-sm font-semibold text-brand">{v.qr.label}</figcaption>
          </figure>
        )}

        <p className="text-center font-serif text-xl">{v.thanks}</p>
      </div>
      <div aria-hidden className="h-2 bg-foreground" />
    </article>
  );
}

function ShareIcon() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="18" cy="5" r="2.5" />
      <circle cx="6" cy="12" r="2.5" />
      <circle cx="18" cy="19" r="2.5" />
      <path d="M8.2 10.8l7.6-4.4M8.2 13.2l7.6 4.4" />
    </svg>
  );
}

function WhatsAppIcon() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 20l1.3-3.8A8 8 0 1112 20a8 8 0 01-4.1-1.1L4 20z" />
      <path d="M9 8.5c0 3.5 3 6.5 6.5 6.5l1-1.6-2-1-1 1a4.5 4.5 0 01-2.4-2.4l1-1-1-2L9 8.5z" />
    </svg>
  );
}
