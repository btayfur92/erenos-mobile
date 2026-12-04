"use client";

import { useRouter } from "next/navigation";
import { useOptimistic, useState, useTransition } from "react";
import Link from "next/link";
import { FlaskConical, Loader2, Send } from "lucide-react";
import { markSampleSent } from "@/app/(app)/actions";
import { SampleSentSheet } from "@/components/record-actions";
import { formatDateTime, formatQty } from "@/lib/format";
import { RECORD_TYPE_LABEL, type RecordType } from "@/lib/types";

/** Sevkiyat sekmesindeki numune: "Numune istendi" denen kayıt; buradan da gönderildi işaretlenir. */
export interface SampleShipment {
  id: string;
  type: RecordType;
  hospital: string;
  file_no: string | null;
  sample_requested_at: string | null;
  sample_note: string | null;
  sample_sent_at: string | null;
  sample_sent_by: string | null;
  sample_sent_note: string | null;
  sample_items: { product_name: string; quantity: number; unit: string; sort_order: number }[];
}

export function SampleShipmentCard({
  item: r,
  names,
  canMark,
}: {
  item: SampleShipment;
  names: Record<string, string>;
  canMark: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string>();
  const [open, setOpen] = useState(false);
  const [opt, setOpt] = useOptimistic(false);
  // Gönderildi işaretlenen numune Bekleyen listesinden hemen çıkar.
  if (opt) return null;
  const sent = !!r.sample_sent_at;
  const items = [...(r.sample_items ?? [])].sort((a, b) => a.sort_order - b.sort_order);

  return (
    <div className="card p-4">
      <div className="flex items-start gap-3">
        <span
          className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${sent ? "bg-sky-50 text-sky-700" : "bg-violet-50 text-violet-700"}`}
        >
          {sent ? <Send size={20} /> : <FlaskConical size={20} />}
        </span>
        <div className="min-w-0 flex-1">
          <span className="mb-0.5 inline-block rounded-md bg-violet-50 px-1.5 py-px text-[11px] font-semibold text-violet-700">Numune</span>
          <Link href={`/kayit/${r.id}`} className="block truncate text-[15px] font-semibold hover:text-brand-600">
            {r.hospital}
          </Link>
          <p className="text-[12px] text-muted">
            {r.sample_requested_at && <b className="font-semibold text-ink/80">İstendi: {formatDateTime(r.sample_requested_at)}</b>}
            {` · ${RECORD_TYPE_LABEL[r.type]}`}
            {r.file_no ? ` · ${r.file_no}` : ""}
          </p>
        </div>
      </div>
      {!!items.length && (
        <ul className="mt-3 divide-y divide-line/70 rounded-xl bg-canvas px-3">
          {items.map((x, i) => (
            <li key={i} className="flex items-baseline justify-between gap-3 py-2 text-[14px]">
              <span className="truncate">{x.product_name}</span>
              <b className="shrink-0 font-semibold tabular-nums">
                {formatQty(x.quantity)} <span className="font-normal text-muted">{x.unit}</span>
              </b>
            </li>
          ))}
        </ul>
      )}
      {r.sample_note && <p className="mt-2 whitespace-pre-line text-[13px] text-muted">{r.sample_note}</p>}
      {sent ? (
        <>
          <p className="mt-3 flex items-center gap-1.5 text-[13px] font-medium text-sky-700">
            <Send size={15} /> Gönderildi {formatDateTime(r.sample_sent_at!)}
            {r.sample_sent_by && names[r.sample_sent_by] ? ` · ${names[r.sample_sent_by]}` : ""}
          </p>
          {r.sample_sent_note && <p className="mt-1 whitespace-pre-line text-[13px] text-muted">{r.sample_sent_note}</p>}
        </>
      ) : (
        canMark && (
          <button onClick={() => setOpen(true)} className="btn-primary mt-3 w-full py-2.5" disabled={pending}>
            {pending ? <Loader2 size={17} className="animate-spin" /> : <Send size={17} />} Numune gönderildi
          </button>
        )
      )}
      {error && <p className="mt-2 text-[13px] font-medium text-accent-600">{error}</p>}
      {open && (
        <SampleSentSheet
          onClose={() => setOpen(false)}
          onSubmit={(note) => {
            setOpen(false);
            start(async () => {
              setError(undefined);
              setOpt(true);
              const res = await markSampleSent(r.id, note);
              if (!res.ok) setError(res.error);
              else router.refresh();
            });
          }}
        />
      )}
    </div>
  );
}
