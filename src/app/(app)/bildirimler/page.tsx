import Link from "next/link";
import type { Metadata } from "next";
import { Bell, ChevronRight } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/empty-state";
import { MarkNotificationsRead } from "@/components/mark-notifications-read";
import { formatDateTime } from "@/lib/format";
import type { AppNotification } from "@/lib/types";

export const metadata: Metadata = { title: "Bildirimler" };

/** Kişiye gelen bildirimler (telefona düşenlerin aynısı); en yeni üstte, son 60 gün. Okunmamışlar vurgulu. */
export default async function NotificationsPage() {
  const { supabase } = await requireUser();
  const since = new Date(Date.now() - 60 * 24 * 3600 * 1000).toISOString();
  const { data } = await supabase
    .from("notifications")
    .select("*")
    .eq("hidden", false) // tekrarlayan hatırlatmaların kopyaları listede gösterilmez
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(200)
    .returns<AppNotification[]>();
  const list = data ?? [];
  const unread = list.filter((n) => !n.read_at).length;
  // Sayfa açılınca okundu yapılır; az önce okunanlar birkaç dakika daha yeni olarak vurgulu kalır.
  const freshSince = Date.now() - 3 * 60 * 1000;
  const isNew = (n: AppNotification) => !n.read_at || new Date(n.read_at).getTime() > freshSince;

  return (
    <>
      <PageHeader title="Bildirimler" subtitle="Son 60 gün" back="/" />
      <main className="mx-auto max-w-xl px-4 pt-4 pb-6">
        {unread > 0 && <MarkNotificationsRead />}
        {list.length ? (
          <ul className="space-y-2">
            {list.map((n) => {
              const inner = (
                <>
                  <span
                    className={`mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl ${
                      isNew(n) ? "bg-brand-600 text-white" : "bg-canvas text-muted"
                    }`}
                  >
                    <Bell size={17} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <b className={`block text-[14px] leading-snug ${isNew(n) ? "font-semibold" : "font-medium"}`}>{n.title}</b>
                    {n.body && <span className="mt-0.5 block text-[13px] leading-snug text-muted">{n.body}</span>}
                    <span className="mt-1 block text-[12px] text-muted">{formatDateTime(n.created_at)}</span>
                  </span>
                  {n.url && <ChevronRight size={18} className="mt-2 shrink-0 text-muted" />}
                </>
              );
              const cls = `card flex items-start gap-3 p-3.5 ${isNew(n) ? "ring-1 ring-brand-200 bg-brand-50/40" : ""}`;
              return (
                <li key={n.id}>
                  {n.url ? (
                    <Link href={n.url} prefetch={false} className={cls}>
                      {inner}
                    </Link>
                  ) : (
                    <div className={cls}>{inner}</div>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState icon={<Bell size={26} />} title="Bildirim yok" text="Telefonunuza gelen bildirimler burada da görünür." />
        )}
      </main>
    </>
  );
}
