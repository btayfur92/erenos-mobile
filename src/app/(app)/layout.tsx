import { requireUser } from "@/lib/auth";
import { Suspense } from "react";
import { AutoRefresh } from "@/components/auto-refresh";
import { NavTracker } from "@/components/back-button";
import { BottomNav } from "@/components/bottom-nav";
import { canSell } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { supabase, profile } = await requireUser();
  // Rozet: doğrudan teminden aktarılan + elle eklenen bekleyen sevkiyatlar + gönderilmeyi bekleyen numuneler
  const [{ count: outgoing }, { count: manual }, { count: samples }] = await Promise.all([
    supabase.from("shipments").select("id", { count: "exact", head: true }).eq("status", "sevk_bekliyor"),
    supabase.from("manual_shipments").select("id", { count: "exact", head: true }).eq("status", "bekliyor"),
    supabase.from("records").select("id", { count: "exact", head: true }).eq("status", "numune_istendi"),
  ]);

  return (
    <div className="min-h-dvh pb-28">
      {children}
      <AutoRefresh />
      <Suspense>
        <NavTracker />
      </Suspense>
      <BottomNav pendingShipments={(outgoing ?? 0) + (manual ?? 0) + (samples ?? 0)} canAdd={canSell(profile.role)} />
    </div>
  );
}
