"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import type { Dictionary } from "@/i18n/dictionaries";
import {
  PAYMENT_QR_MAX_FILE_BYTES,
  PAYMENT_QR_MAX_LENGTH,
  PAYMENT_QR_MAX_SIDE,
  isValidPaymentQr,
} from "@/lib/payment-qr";
import { removePaymentQr, savePaymentQr } from "@/lib/payment-qr-actions";
import { InlineLoader } from "@/components/loader";

type Strings = Dictionary["dashboard"]["profile"]["paymentQr"];

/**
 * Loads the picked image, scales it so the longest side is at most
 * PAYMENT_QR_MAX_SIDE, and returns it as a data: URL. PNG keeps QR edges
 * sharp; a photo of a QR that comes out too big falls back to JPEG.
 */
async function resizeToDataUrl(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, PAYMENT_QR_MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no canvas");
  // White background so transparent PNGs stay scannable.
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  const png = canvas.toDataURL("image/png");
  if (png.length <= PAYMENT_QR_MAX_LENGTH) return png;
  return canvas.toDataURL("image/jpeg", 0.85);
}

export function PaymentQr({ qr, canEdit, t }: { qr: string | null; canEdit: boolean; t: Strings }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ""; // let the same file be picked again
    if (!file) return;
    setError(null);
    if (!file.type.startsWith("image/")) return setError(t.errors.notImage);
    if (file.size > PAYMENT_QR_MAX_FILE_BYTES) return setError(t.errors.tooBig);

    startTransition(async () => {
      let dataUrl: string;
      try {
        dataUrl = await resizeToDataUrl(file);
      } catch {
        setError(t.errors.notImage);
        return;
      }
      if (!isValidPaymentQr(dataUrl)) {
        setError(t.errors.tooBig);
        return;
      }
      const res = await savePaymentQr(dataUrl);
      if (!res.ok) {
        setError(res.error === "invalid_image" ? t.errors.notImage : t.errors.failed);
        return;
      }
      router.refresh();
    });
  }

  function onRemove() {
    setError(null);
    startTransition(async () => {
      const res = await removePaymentQr();
      if (!res.ok) {
        setError(t.errors.failed);
        return;
      }
      router.refresh();
    });
  }

  const buttonBase =
    "inline-flex h-11 items-center justify-center gap-2 rounded-full px-5 text-sm font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-wait disabled:opacity-60";

  return (
    <div className="overflow-hidden rounded-2xl border border-accent-strong/60 bg-surface/70 shadow-sm" data-testid="payment-qr">
      <h2 className="border-b border-foreground/10 px-5 py-3 font-sans text-xs font-medium uppercase tracking-[0.15em] text-muted sm:px-6">
        {t.title}
      </h2>
      <div className="flex flex-col items-center gap-5 p-5 sm:flex-row sm:items-start sm:p-6">
        <div className="flex h-48 w-48 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-foreground/10 bg-white">
          {qr ? (
            // eslint-disable-next-line @next/next/no-img-element -- data: URL, nothing to optimize
            <img src={qr} alt={t.alt} className="h-full w-full object-contain" data-testid="payment-qr-image" />
          ) : (
            <span className="px-4 text-center text-sm text-muted">{t.empty}</span>
          )}
        </div>

        <div className="flex min-w-0 flex-col items-center gap-3 text-center sm:items-start sm:text-left">
          <p className="text-sm leading-6 text-muted">{canEdit ? t.hint : t.ownerOnly}</p>

          {canEdit && (
            <div className="flex flex-wrap justify-center gap-2 sm:justify-start">
              <input
                ref={inputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="sr-only"
                tabIndex={-1}
                aria-hidden
                onChange={onPick}
                data-testid="payment-qr-input"
              />
              <button
                type="button"
                disabled={pending}
                aria-busy={pending || undefined}
                onClick={() => inputRef.current?.click()}
                data-testid="payment-qr-upload"
                className={`${buttonBase} bg-foreground text-background hover:bg-foreground/85 focus-visible:outline-accent-strong`}
              >
                {pending && (
                  <InlineLoader className="text-lg" />
                )}
                {pending ? t.saving : qr ? t.replace : t.upload}
              </button>
              {qr && (
                <button
                  type="button"
                  disabled={pending}
                  onClick={onRemove}
                  data-testid="payment-qr-remove"
                  className={`${buttonBase} border border-foreground/20 hover:bg-accent/60 focus-visible:outline-accent-strong`}
                >
                  {t.remove}
                </button>
              )}
            </div>
          )}

          {error && (
            <p role="alert" className="text-sm text-red-600" data-testid="payment-qr-error">
              {error}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
