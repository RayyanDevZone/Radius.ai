// Bill receipt: one view model, three outputs.
//
//   buildReceiptView()  every line of the receipt, already formatted (labels,
//                       ₹ amounts, dates), so the screen, the image and the
//                       message always say exactly the same thing
//   receiptMessage()    plain text for WhatsApp / SMS (WhatsApp *bold*)
//   drawReceiptImage()  the receipt as a PNG, drawn on a <canvas> (no library)
//
// Client-only (the image needs a browser canvas).
import type { BillReceipt } from "@/lib/bill-receipt-data";
import { BUSINESS_TIME_ZONE } from "@/lib/deliveries";
import { fill } from "@/lib/format";
import { formatDay } from "@/lib/format";
import { moneyFormatter, toPaise } from "@/lib/money";
import { formatVehicleNumber } from "@/lib/vehicles";
import type { Dictionary } from "@/i18n/dictionaries";

type D = Dictionary["dashboard"];

export type ReceiptView = {
  business: string;
  heading: string;
  storeLines: string[];
  meta: { label: string; value: string }[];
  /** "Not delivered yet" / "Cancelled", for bills that aren't final. */
  notice: { text: string; tone: "warn" | "muted" } | null;
  notes: { label: string; text: string } | null;
  billTo: { label: string; name: string; lines: string[] };
  columns: { item: string; qty: string; rate: string; amount: string };
  /** discount: e.g. "Discount −₹100.00", null when none. */
  items: { name: string; detail: string | null; qty: string; rate: string; discount: string | null; amount: string }[];
  count: string;
  total: { label: string; value: string };
  /** Paid now / on credit / previous balance / old balance paid. */
  rows: { label: string; value: string; hint?: string }[];
  /** Null when the bill isn't delivered (it isn't on the shop's account yet). */
  balance: { label: string; value: string; tone: "due" | "clear" } | null;
  qr: { src: string; label: string } | null;
  thanks: string;
  /** For the message and the file name. */
  number: number;
  greeting: string;
  intro: string;
  fileName: string;
};

/** "25.000" → "25", "0.500" → "0.5" */
const trimNumber = (v: string) => (v.includes(".") ? v.replace(/\.?0+$/, "") : v);

/**
 * "21 Nov 2026, 4:35 pm". The date and the time are each kept on one line
 * (no-break spaces), so a narrow column wraps between them, never inside.
 */
export function formatBillDate(locale: string, iso: string) {
  const tag = locale === "hi" ? "hi-IN" : "en-IN";
  const at = new Date(iso);
  const keep = (s: string) => s.replace(/\s+/g, "\u00a0");
  const day = new Intl.DateTimeFormat(tag, { day: "numeric", month: "short", year: "numeric", timeZone: BUSINESS_TIME_ZONE }).format(at);
  const time = new Intl.DateTimeFormat(tag, { hour: "numeric", minute: "2-digit", timeZone: BUSINESS_TIME_ZONE }).format(at);
  return `${keep(day)}, ${keep(time)}`;
}

export function buildReceiptView(r: BillReceipt, d: D, locale: string): ReceiptView {
  const t = d.bill.receipt;
  const money = moneyFormatter(locale);
  const due = toPaise(r.due);
  const balance = r.balance === null ? null : toPaise(r.balance);
  const previous = r.previousBalance === null ? BigInt(0) : toPaise(r.previousBalance);
  const delivered = r.status === "delivered";
  /** "-250.00" → "250.00" */
  const abs = (v: string) => v.replace(/^-/, "");

  const storeLines = [
    r.store.name + (r.store.address ? ` · ${r.store.address}` : ""),
    [r.store.firmNumber && `${t.firmNo} ${r.store.firmNumber}`, r.business.phone && `${t.phone} ${r.business.phone}`].filter(Boolean).join("  ·  "),
  ].filter(Boolean);

  const methods = r.methods.map((m) => d.payments.methods[m]).join(", ");

  return {
    business: r.business.name,
    heading: t.heading,
    storeLines,
    meta: [
      { label: t.billNo, value: `#${r.number}` },
      { label: t.date, value: formatBillDate(locale, r.billedAt) },
      ...(delivered ? [] : [{ label: t.status, value: d.deliveries.statuses[r.status] }]),
      ...(delivered ? [] : [{ label: t.scheduledFor, value: formatDay(locale, r.scheduledFor) }]),
      ...(r.billedBy ? [{ label: t.billedBy, value: r.billedBy }] : []),
      ...(r.vehicleNumber ? [{ label: t.vehicle, value: formatVehicleNumber(r.vehicleNumber) }] : []),
    ],
    notice: delivered
      ? null
      : r.status === "cancelled"
        ? { text: t.cancelled, tone: "muted" }
        : { text: t.notDelivered, tone: "warn" },
    notes: r.notes ? { label: t.notes, text: r.notes } : null,
    billTo: {
      label: t.billTo,
      name: r.shop.firmName,
      lines: [`${t.owner}: ${r.shop.ownerName}`, r.shop.address, `${t.mobile}: ${r.shop.mobile}`],
    },
    columns: { item: t.item, qty: t.qty, rate: t.rate, amount: t.amount },
    items: r.items.map((i) => ({
      name: i.name,
      detail:
        [
          i.sizeValue && i.sizeUnit ? `${trimNumber(i.sizeValue)} ${d.products.sizeUnits[i.sizeUnit]}` : null,
          i.hsnCode ? `${t.hsn} ${i.hsnCode}` : null,
        ]
          .filter(Boolean)
          .join(" · ") || null,
      qty: i.unit ? `${i.quantity} ${d.products.units[i.unit]}` : String(i.quantity),
      rate: money(i.unitPrice),
      discount: toPaise(i.discount) > BigInt(0) ? `${t.discount} −${money(i.discount)}` : null,
      amount: money(i.lineTotal),
    })),
    count: r.items.length === 1 ? fill(t.countOne, { qty: r.totalQuantity }) : fill(t.count, { items: r.items.length, qty: r.totalQuantity }),
    total: { label: t.total, value: money(r.total) },
    rows: [
      { label: t.paid, value: money(r.paid), hint: methods ? fill(t.paidBy, { methods }) : undefined },
      due > BigInt(0) ? { label: t.due, value: money(r.due) } : { label: t.due, value: t.paidInFull },
      ...(r.previousBalance !== null && previous !== BigInt(0)
        ? [{ label: t.previousBalance, value: previous < BigInt(0) ? `${t.advance} ${money(abs(r.previousBalance))}` : money(r.previousBalance) }]
        : []),
      ...(toPaise(r.oldPaid) > BigInt(0)
        ? [
            {
              label: t.oldPaid,
              value: `− ${money(r.oldPaid)}`,
              hint: r.oldPaidMethods.length ? fill(t.paidBy, { methods: r.oldPaidMethods.map((m) => d.payments.methods[m]).join(", ") }) : undefined,
            },
          ]
        : []),
    ],
    balance:
      balance === null || r.balance === null
        ? null
        : balance > BigInt(0)
          ? { label: t.balance, value: money(r.balance), tone: "due" }
          : balance < BigInt(0)
            ? { label: t.advance, value: money(abs(r.balance)), tone: "clear" }
            : { label: t.balance, value: money("0"), tone: "clear" },
    qr: r.paymentQr ? { src: r.paymentQr, label: t.scanToPay } : null,
    thanks: t.thanks,
    number: r.number,
    greeting: fill(t.greeting, { owner: r.shop.ownerName }),
    intro: fill(t.intro, { business: r.business.name }),
    fileName: `bill-${r.number}.png`,
  };
}

/** The whole bill as a message. WhatsApp shows *text* in bold; other apps show the stars. */
export function receiptMessage(v: ReceiptView): string {
  const lines: string[] = [];
  lines.push(`*${v.business}*`, ...v.storeLines, "");
  lines.push(v.meta.map((m) => `${m.label}: ${m.value}`).join("\n"), "");
  if (v.notice) lines.push(`*${v.notice.text}*`, "");
  lines.push(v.greeting, v.intro, "");
  v.items.forEach((i, n) => {
    lines.push(`${n + 1}. ${i.name}${i.detail ? ` (${i.detail})` : ""}`, `    ${i.qty} × ${i.rate}${i.discount ? ` (${i.discount})` : ""} = *${i.amount}*`);
  });
  lines.push(`_${v.count}_`, "");
  lines.push(`*${v.total.label}: ${v.total.value}*`);
  for (const r of v.rows) lines.push(`${r.label}: ${r.value}${r.hint ? ` (${r.hint})` : ""}`);
  if (v.balance) lines.push(`*${v.balance.label}: ${v.balance.value}*`);
  if (v.notes) lines.push("", `${v.notes.label}: ${v.notes.text}`);
  lines.push("", v.thanks);
  return lines.join("\n");
}

/* ------------------------------------------------------------------ */
/* Image                                                              */
/* ------------------------------------------------------------------ */

const C = {
  paper: "#faf8f3",
  ink: "#1f3a2b",
  muted: "#5b6f62",
  brand: "#2f7d52",
  accent: "#cfe9d6",
  accentStrong: "#8fcf9f",
  line: "rgba(31,58,43,0.14)",
  dueBg: "#fff7e6",
  dueInk: "#8a4b0b",
};

export type ReceiptFonts = { sans: string; serif: string };

/** The page's own fonts (next/font gives them generated names), read from live elements. */
export function readFonts(sansEl: HTMLElement | null, serifEl: HTMLElement | null): ReceiptFonts {
  const sans = (sansEl && getComputedStyle(sansEl).fontFamily) || "system-ui, sans-serif";
  const serif = (serifEl && getComputedStyle(serifEl).fontFamily) || "Georgia, serif";
  return { sans, serif };
}

const W = 1080;
const PAD = 72;

/**
 * Draws the receipt on a canvas and returns it as a PNG. 1080 px wide (sharp
 * on phones and in WhatsApp), as tall as the bill needs.
 */
export async function drawReceiptImage(v: ReceiptView, fonts: ReceiptFonts): Promise<Blob> {
  if (document.fonts?.ready) await document.fonts.ready;
  const qrImage = v.qr ? await loadImage(v.qr.src).catch(() => null) : null;

  // Draw on a tall canvas, then crop to the height actually used.
  const maxH = 1900 + v.items.length * 170 + (v.notes ? Math.ceil(v.notes.text.length / 40) * 40 : 0) + (qrImage ? 520 : 0);
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = maxH;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no canvas");

  const font = (size: number, weight = 400, family = fonts.sans) => `${weight} ${size}px ${family}`;
  const text = (s: string, x: number, y: number, f: string, color: string, align: CanvasTextAlign = "left") => {
    ctx.font = f;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = "alphabetic";
    ctx.fillText(s, x, y);
  };
  /** Word-wraps `s` to `width`; returns the lines. */
  const wrap = (s: string, f: string, width: number) => {
    ctx.font = f;
    const out: string[] = [];
    let line = "";
    // Ordinary spaces only: no-break spaces (dates, times) stay together.
    for (const word of s.split(/[ \t\n]+/)) {
      const next = line ? `${line} ${word}` : word;
      if (ctx.measureText(next).width <= width || !line) line = next;
      else {
        out.push(line);
        line = word;
      }
    }
    if (line) out.push(line);
    return out;
  };
  const rule = (y: number, dashed = false) => {
    ctx.save();
    ctx.strokeStyle = C.line;
    ctx.lineWidth = 2;
    if (dashed) ctx.setLineDash([10, 10]);
    ctx.beginPath();
    ctx.moveTo(PAD, y);
    ctx.lineTo(W - PAD, y);
    ctx.stroke();
    ctx.restore();
  };

  ctx.fillStyle = C.paper;
  ctx.fillRect(0, 0, W, maxH);

  // Header band.
  let y = 0;
  const headerLines = v.storeLines.flatMap((l) => wrap(l, font(28), W - PAD * 2 - 280));
  const bandH = 210 + headerLines.length * 40;
  ctx.fillStyle = C.ink;
  ctx.fillRect(0, 0, W, bandH);
  text(v.heading.toUpperCase(), W - PAD, 92, font(24, 600), C.accentStrong, "right");
  text(`#${v.number}`, W - PAD, 150, font(56, 400, fonts.serif), "#ffffff", "right");
  const nameLines = wrap(v.business, font(64, 400, fonts.serif), W - PAD * 2 - 280).slice(0, 2);
  y = 118;
  for (const l of nameLines) {
    text(l, PAD, y, font(64, 400, fonts.serif), "#ffffff");
    y += 66;
  }
  y += 4;
  for (const l of headerLines) {
    text(l, PAD, y, font(28), "rgba(255,255,255,0.78)");
    y += 40;
  }
  y = Math.max(y, bandH) + 56;

  // Bill no. / date / status / billed by / vehicle: three per row. A value
  // that doesn't fit wraps onto more lines (never cut off), and its row grows.
  const metaW = (W - PAD * 2) / 3;
  for (let start = 0; start < v.meta.length; start += 3) {
    const row = v.meta.slice(start, start + 3).map((m) => ({ ...m, lines: wrap(m.value, font(30, 600), metaW - 24) }));
    row.forEach((m, i) => {
      const x = PAD + i * metaW;
      text(m.label.toUpperCase(), x, y, font(22, 600), C.muted);
      m.lines.forEach((l, k) => text(l, x, y + 42 + k * 38, font(30, 600), C.ink));
    });
    y += 96 + (Math.max(...row.map((m) => m.lines.length)) - 1) * 38;
  }
  y -= 12;
  if (v.notice) {
    const lines = wrap(v.notice.text, font(28, 600), W - PAD * 2 - 40);
    const h = 36 + lines.length * 38;
    ctx.fillStyle = v.notice.tone === "warn" ? C.dueBg : "rgba(31,58,43,0.07)";
    roundRect(ctx, PAD - 16, y, W - PAD * 2 + 32, h, 20);
    ctx.fill();
    lines.forEach((l, k) => text(l, PAD + 8, y + 46 + k * 38, font(28, 600), v.notice!.tone === "warn" ? C.dueInk : C.muted));
    y += h + 28;
  }
  rule(y);
  y += 54;

  // Bill to.
  text(v.billTo.label.toUpperCase(), PAD, y, font(22, 600), C.brand);
  y += 50;
  for (const l of wrap(v.billTo.name, font(40, 700), W - PAD * 2)) {
    text(l, PAD, y, font(40, 700), C.ink);
    y += 48;
  }
  for (const line of v.billTo.lines) {
    for (const l of wrap(line, font(28), W - PAD * 2)) {
      text(l, PAD, y, font(28), C.muted);
      y += 38;
    }
  }
  y += 26;

  // Items: name and amount, then "qty × rate · size · HSN" underneath.
  const colAmt = W - PAD;
  const nameW = W - PAD * 2 - 260;
  ctx.fillStyle = C.accent;
  roundRect(ctx, PAD - 16, y, W - PAD * 2 + 32, 60, 16);
  ctx.fill();
  const hy = y + 40;
  text(`${v.columns.item}  (${v.columns.qty} × ${v.columns.rate})`.toUpperCase(), PAD + 4, hy, font(22, 700), C.ink);
  text(v.columns.amount.toUpperCase(), colAmt - 4, hy, font(22, 700), C.ink, "right");
  y += 60 + 50;

  v.items.forEach((it, i) => {
    const nameLines = wrap(`${i + 1}. ${it.name}`, font(30, 600), nameW);
    text(it.amount, colAmt - 4, y, font(30, 700), C.ink, "right");
    nameLines.forEach((l, k) => text(l, PAD + 4, y + k * 40, font(30, 600), C.ink));
    y += (nameLines.length - 1) * 40 + 38;
    const sub = [`${it.qty} × ${it.rate}`, it.discount, it.detail].filter(Boolean).join("  ·  ");
    for (const l of wrap(sub, font(25), W - PAD * 2 - 40)) {
      text(l, PAD + 4, y, font(25), C.muted);
      y += 34;
    }
    y += 4;
    if (i < v.items.length - 1) rule(y - 6, true);
    y += 42;
  });
  text(v.count, PAD + 4, y, font(24), C.muted);
  y += 30;
  rule(y);
  y += 70;

  // Totals.
  text(v.total.label, PAD, y, font(34, 600), C.ink);
  text(v.total.value, W - PAD, y, font(52, 400, fonts.serif), C.ink, "right");
  y += 62;
  for (const r of v.rows) {
    text(r.label, PAD, y, font(28), C.muted);
    text(r.value, W - PAD, y, font(30, 600), C.ink, "right");
    if (r.hint) {
      y += 34;
      text(r.hint, PAD, y, font(22), C.brand);
    }
    y += 50;
  }
  y += 6;
  if (v.balance) {
    const due = v.balance.tone === "due";
    ctx.fillStyle = due ? C.dueBg : C.accent;
    roundRect(ctx, PAD - 16, y, W - PAD * 2 + 32, 108, 24);
    ctx.fill();
    text(v.balance.label, PAD + 12, y + 66, font(32, 700), due ? C.dueInk : C.ink);
    text(v.balance.value, W - PAD - 12, y + 72, font(52, 400, fonts.serif), due ? C.dueInk : C.ink, "right");
    y += 108 + 60;
  } else {
    y += 20;
  }
  if (v.notes) {
    text(v.notes.label.toUpperCase(), PAD, y, font(22, 600), C.muted);
    y += 40;
    for (const l of wrap(v.notes.text, font(28), W - PAD * 2)) {
      text(l, PAD, y, font(28), C.ink);
      y += 38;
    }
    y += 40;
  }

  // Payment QR.
  if (qrImage && v.qr) {
    const size = 360;
    const x = (W - size) / 2;
    ctx.fillStyle = "#ffffff";
    roundRect(ctx, x - 24, y, size + 48, size + 48, 28);
    ctx.fill();
    ctx.strokeStyle = C.line;
    ctx.lineWidth = 2;
    ctx.stroke();
    const scale = Math.min(size / qrImage.width, size / qrImage.height);
    const w = qrImage.width * scale;
    const h = qrImage.height * scale;
    ctx.drawImage(qrImage, x + (size - w) / 2, y + 24 + (size - h) / 2, w, h);
    y += size + 48 + 46;
    text(v.qr.label, W / 2, y, font(28, 600), C.brand, "center");
    y += 60;
  }

  // Footer.
  text(v.thanks, W / 2, y + 10, font(36, 400, fonts.serif), C.ink, "center");
  y += 60;
  // Brand strip along the bottom edge.
  const H = y + 40;
  ctx.fillStyle = C.ink;
  ctx.fillRect(0, H - 14, W, 14);

  const out = document.createElement("canvas");
  out.width = W;
  out.height = H;
  out.getContext("2d")!.drawImage(canvas, 0, 0);
  return new Promise((resolve, reject) => out.toBlob((b) => (b ? resolve(b) : reject(new Error("toBlob failed"))), "image/png"));
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}
