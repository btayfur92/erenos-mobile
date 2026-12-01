import Link from "next/link";
import { Archive } from "lucide-react";
import type { createClient } from "@/lib/supabase/server";
import { EmptyState } from "@/components/empty-state";
import { formatDate, formatMoney, formatQty } from "@/lib/format";
import { lineName, type RecordLine, type RecordType, type SalesRecord } from "@/lib/types";
import { TypeBadge } from "@/components/status-badge";
import { ilikePattern, matchesTokens, searchTokens } from "@/lib/search";

type SupabaseClient = Awaited<ReturnType<typeof createClient>>;

type Row = RecordLine & { records: Pick<SalesRecord, "id" | "hospital" | "file_no" | "record_date" | "status" | "type" | "created_at"> };

/**
 * Reddedilen doğrudan temin / ihale kalemleri ve onaylananlarda onaylanmayan kalemler:
 * "hangi ürüne hangi fiyatı verdik, reddedildi" bilgisini ürün ve hastane bazında arar.
 * Ana ekrandaki "Reddedilen" sekmesinde (türü rozetle) ve ihale sekmelerinin Reddedilen bölümünde (yalnız o tür) gösterilir.
 */
const ALL_TYPES: RecordType[] = ["dogrudan_temin", "ihale_siparisi", "dmo_ihalesi"];

export async function RejectedList({
  supabase,
  term,
  types = ALL_TYPES,
}: {
  supabase: SupabaseClient;
  term: string;
  types?: RecordType[];
}) {
  let query = supabase
    .from("record_lines")
    .select("*, records!inner(id, hospital, file_no, record_date, status, type, created_at)")
    .in("records.type", types)
    .eq("approved", false)
    .in("records.status", ["reddedildi", "onaylandi"])
    .order("created_at", { ascending: false })
    .limit(300);
  // Arama: her kelime ürün, hastane veya dosya noda geçmeli (Türkçe harf duyarsız). En uzun kelimeyle
  // veritabanında ürün ve hastane için ön eleme yapılır, kesin eşleşme matchesTokens ile.
  const tokens = searchTokens(term);
  const key = [...tokens].sort((a, b) => b.length - a.length)[0];
  if (key) query = query.ilike("product_name", ilikePattern(key));

  const { data } = await query.returns<Row[]>();
  let rows = data ?? [];
  if (key) {
    // Hastane adına göre de ara
    const { data: byHospital } = await supabase
      .from("record_lines")
      .select("*, records!inner(id, hospital, file_no, record_date, status, type, created_at)")
      .in("records.type", types)
      .eq("approved", false)
      .in("records.status", ["reddedildi", "onaylandi"])
      .ilike("records.hospital", ilikePattern(key))
      .order("created_at", { ascending: false })
      .limit(300)
      .returns<Row[]>();
    const seen = new Set(rows.map((r) => r.id));
    rows = [...rows, ...(byHospital ?? []).filter((r) => !seen.has(r.id))].filter((r) =>
      matchesTokens(tokens, r.product_name, r.records.hospital, r.records.file_no),
    );
  }
  // En yeni tarih en üstte; aynı gündekilerde son girilen önce.
  rows.sort(
    (a, b) => b.records.record_date.localeCompare(a.records.record_date) || b.records.created_at.localeCompare(a.records.created_at),
  );

  // Kayıt bazında grupla
  const groups = new Map<string, { rec: Row["records"]; lines: Row[] }>();
  for (const r of rows) {
    const g = groups.get(r.records.id) ?? { rec: r.records, lines: [] };
    g.lines.push(r);
    groups.set(r.records.id, g);
  }

  return (
    <div className="mt-4 space-y-3">
      {groups.size ? (
        [...groups.values()].map(({ rec, lines }) => (
          <Link key={rec.id} href={`/kayit/${rec.id}`} className="card block p-4">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                {types.length > 1 && (
                  <div className="mb-1">
                    <TypeBadge type={rec.type} />
                  </div>
                )}
                <h3 className="truncate text-[15px] font-semibold">{rec.hospital}</h3>
                <p className="text-[12px] text-muted">
                  {formatDate(rec.record_date)}
                  {rec.file_no ? ` · ${rec.file_no}` : ""}
                </p>
              </div>
              <span
                className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                  rec.status === "reddedildi" ? "bg-accent-50 text-accent-700" : "bg-amber-50 text-amber-700"
                }`}
              >
                {rec.status === "reddedildi" ? "Reddedildi" : "Kısmen onaylandı"}
              </span>
            </div>
            <ul className="mt-3 divide-y divide-line/70 rounded-xl bg-canvas px-3">
              {lines.map((l) => (
                <li key={l.id} className="flex items-baseline justify-between gap-3 py-2 text-[14px]">
                  <span className="min-w-0">
                    <span className="block truncate">{lineName(l)}</span>
                    <span className="text-[12px] text-muted">
                      {formatQty(l.quantity)} {l.unit}
                    </span>
                  </span>
                  {l.unit_price === null ? (
                    <span className="shrink-0 text-[12px] text-muted">fiyat girilmedi</span>
                  ) : (
                    <b className="shrink-0 font-semibold tabular-nums">{formatMoney(l.unit_price, l.currency)}</b>
                  )}
                </li>
              ))}
            </ul>
          </Link>
        ))
      ) : (
        <EmptyState
          icon={<Archive size={26} />}
          title={term ? "Sonuç bulunamadı" : "Reddedilen kayıt yok"}
          text={term ? undefined : "Reddedilen ve bize kalmayan ürünler fiyatlarıyla birlikte burada saklanır."}
        />
      )}
    </div>
  );
}
