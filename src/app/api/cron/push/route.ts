import { NextResponse, type NextRequest } from "next/server";
import { flushQueue } from "@/lib/push";

export const dynamic = "force-dynamic";

/**
 * Telefon bildirimi kuyruğunu boşaltır: her kişiye dakikada en fazla 1 bildirim.
 * Supabase pg_cron (supabase/cron.sql) her dakika, yalnızca kuyrukta bekleyen bildirim varsa çağırır.
 */
async function handle(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const given = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? request.nextUrl.searchParams.get("key");
  if (!secret || given !== secret) return NextResponse.json({ error: "Yetkisiz" }, { status: 401 });
  return NextResponse.json(await flushQueue());
}

export const GET = handle;
export const POST = handle;
