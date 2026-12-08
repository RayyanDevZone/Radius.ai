"use client";

import { useState } from "react";
import { InlineLoader } from "@/components/loader";

type Format = "xlsx" | "csv";

type Labels = {
  xlsx: string;
  xlsxHint: string;
  csv: string;
  csvHint: string;
  preparing: string;
  done: string;
  failed: string;
};

const buttonClass =
  "flex w-full items-center gap-3 rounded-2xl border border-accent-strong/60 bg-background/60 p-4 text-left transition enabled:hover:-translate-y-0.5 enabled:hover:bg-accent/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-strong disabled:cursor-wait disabled:opacity-60";

/** Downloads everything from /api/export (owner-only; checked on the server too). */
export function ExportData({ labels }: { labels: Labels }) {
  const [pending, setPending] = useState<Format | null>(null);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  async function download(format: Format) {
    setPending(format);
    setStatus(null);
    try {
      const res = await fetch(`/api/export?format=${format}`, { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      const name =
        /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") ?? "")?.[1] ??
        (format === "csv" ? "radius-export.zip" : "radius-export.xlsx");
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setStatus({ ok: true, text: labels.done });
    } catch (err) {
      console.error("[export] download failed", err);
      setStatus({ ok: false, text: labels.failed });
    } finally {
      setPending(null);
    }
  }

  const options: { format: Format; title: string; hint: string; tag: string }[] = [
    { format: "xlsx", title: labels.xlsx, hint: labels.xlsxHint, tag: "XLSX" },
    { format: "csv", title: labels.csv, hint: labels.csvHint, tag: "CSV" },
  ];

  return (
    <div className="flex flex-col gap-3">
      <div className="grid gap-3 sm:grid-cols-2">
        {options.map((o) => (
          <button
            key={o.format}
            type="button"
            onClick={() => download(o.format)}
            disabled={pending !== null}
            aria-busy={pending === o.format || undefined}
            data-testid={`export-${o.format}`}
            className={buttonClass}
          >
            <span
              aria-hidden
              className="inline-flex h-10 w-12 shrink-0 items-center justify-center rounded-lg bg-foreground text-xs font-semibold tracking-wide text-background"
            >
              {pending === o.format ? <InlineLoader /> : o.tag}
            </span>
            <span className="flex flex-col">
              <span className="font-medium">{pending === o.format ? labels.preparing : o.title}</span>
              <span className="text-sm text-muted">{o.hint}</span>
            </span>
          </button>
        ))}
      </div>
      <p role="status" aria-live="polite" className={`min-h-5 text-sm ${status?.ok === false ? "text-red-700 dark:text-red-400" : "text-muted"}`}>
        {status?.text}
      </p>
    </div>
  );
}
