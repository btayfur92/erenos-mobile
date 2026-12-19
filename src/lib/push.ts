import "server-only";
import webpush from "web-push";
import { createAdminClient } from "./supabase/admin";
import { withBase } from "./config";

export interface PushPayload {
  title: string;
  body: string;
  /** Uygulama içi yol, ör. "/kayit/123" */
  url?: string;
  tag?: string;
}

let configured = false;
function configure() {
  if (configured) return true;
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) return false;
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || "mailto:bilgi@erenosmedikal.com", pub, priv);
  configured = true;
  return true;
}

type Admin = ReturnType<typeof createAdminClient>;
type Target = { excludeUserId?: string; onlyUserId?: string; onlyUserIds?: string[] };
type Sub = { id: string; endpoint: string; p256dh: string; auth: string; user_id: string };

/**
 * Bildirimi tüm aktif kullanıcılara (onlyUserId/onlyUserIds verilirse yalnızca o kişilere) gönderir.
 * excludeUserId verilirse işlemi yapan kişi atlanır.
 *
 * Aralıklı gönderim (Bülent, 19 Aralık 2026): bildirim önce her kişinin bildirim kutusuna (notifications) yazılır ve
 * orada hemen görünür. Telefona (web push) kuyruktan gider: her kişiye dakikada en fazla 1 bildirim, kalanlar sırayla
 * dakikada bir. Kuyruk burada bir kez hemen boşaltılır (ilk bildirim beklemeden gider), sonrasını Supabase pg_cron her
 * dakika /api/cron/push üzerinden boşaltır (supabase/cron.sql).
 *
 * inbox: false (deneme bildirimi) kuyruğa girmez, hemen gönderilir.
 * flush: false ise kuyruk burada boşaltılmaz (çok bildirim üreten işler sonda bir kez flushQueue çağırır).
 * collapseRepeats: kişinin bildirim kutusunda aynı bildirimin okunmamış bir kopyası varsa yenisi listede gizlenir
 * (telefona yine gider). Tekrarlayan hatırlatmalar listeyi kalabalık yapmasın diye.
 */
export async function sendToAll(
  payload: PushPayload,
  opts: Target & { inbox?: boolean; flush?: boolean; collapseRepeats?: boolean } = {},
) {
  const admin = createAdminClient();
  if (opts.inbox === false) return sendNow(admin, payload, opts);

  const queued = await enqueue(admin, payload, opts);
  // Kuyruğa yazılamadıysa (ör. veritabanı güncellemesi henüz yapılmadıysa) bildirim kaybolmasın: eskisi gibi hemen gönder.
  if (!queued) return sendNow(admin, payload, opts);
  if (opts.flush === false) return { sent: 0, failed: 0, queued: queued.count };
  const flushed = await flushQueue(admin);
  return { ...flushed, queued: queued.count };
}

/**
 * Kuyruktan gönderilebilecekleri gönderir: her kişi için en eski 1 bildirim, o kişiye son dakikada gönderim
 * yapılmadıysa. Seçim veritabanında kilitle yapılır (claim_push_queue), eşzamanlı iki çağrı aynı bildirimi iki kez
 * göndermez. Bir bildirim telefona en fazla bir kez gider.
 */
export async function flushQueue(admin: Admin = createAdminClient()) {
  const { data: rows, error } = await admin.rpc("claim_push_queue");
  if (error) {
    console.error("[push] kuyruk okunamadı", error);
    return { sent: 0, failed: 0 };
  }
  const items = (rows ?? []) as { id: string; user_id: string; title: string; body: string; url: string | null; tag: string | null }[];
  if (!items.length || !configure()) {
    if (items.length) console.warn("[push] VAPID anahtarları tanımlı değil, bildirim gönderilmedi.");
    return { sent: 0, failed: 0 };
  }
  const { data: subs, error: subErr } = await admin
    .from("push_subscriptions")
    .select("id, endpoint, p256dh, auth, user_id")
    .in(
      "user_id",
      items.map((i) => i.user_id),
    );
  if (subErr || !subs) {
    console.error("[push] abonelikler okunamadı", subErr);
    return { sent: 0, failed: 0 };
  }
  const byUser = new Map(items.map((i) => [i.user_id, i]));
  return deliver(
    admin,
    (subs as Sub[]).map((s) => {
      const i = byUser.get(s.user_id)!;
      return { sub: s, payload: { title: i.title, body: i.body, url: i.url ?? undefined, tag: i.tag ?? undefined } };
    }),
  );
}

/** Kuyruğa girmeden, hedef kişilerin tüm cihazlarına hemen gönderir. */
async function sendNow(admin: Admin, payload: PushPayload, opts: Target) {
  if (!configure()) {
    console.warn("[push] VAPID anahtarları tanımlı değil, bildirim gönderilmedi.");
    return { sent: 0, failed: 0 };
  }
  let query = admin.from("push_subscriptions").select("id, endpoint, p256dh, auth, user_id");
  if (opts.excludeUserId) query = query.neq("user_id", opts.excludeUserId);
  if (opts.onlyUserId) query = query.eq("user_id", opts.onlyUserId);
  if (opts.onlyUserIds) query = query.in("user_id", opts.onlyUserIds);
  const { data: subs, error } = await query;
  if (error || !subs) {
    console.error("[push] abonelikler okunamadı", error);
    return { sent: 0, failed: 0 };
  }
  return deliver(
    admin,
    (subs as Sub[]).map((sub) => ({ sub, payload })),
  );
}

async function deliver(admin: Admin, jobs: { sub: Sub; payload: PushPayload }[]) {
  const expired: string[] = [];
  let sent = 0;
  await Promise.all(
    jobs.map(async ({ sub: s, payload }) => {
      const body = JSON.stringify({ ...payload, url: withBase(payload.url ?? "/") });
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, body, {
          TTL: 60 * 60 * 4,
          urgency: "high",
        });
        sent++;
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) expired.push(s.id);
        else console.error("[push] gönderim hatası", status, (err as Error).message);
      }
    }),
  );
  if (expired.length) await admin.from("push_subscriptions").delete().in("id", expired);
  return { sent, failed: jobs.length - sent };
}

/**
 * Bildirimi, alacak her aktif kullanıcının bildirim kutusuna yazar (telefonunda bildirim açık olmasa da). Bu kayıtlar
 * aynı zamanda telefon bildirimi kuyruğudur (pushed = false). Yazılamazsa null döner.
 */
async function enqueue(admin: Admin, payload: PushPayload, opts: Target & { collapseRepeats?: boolean }) {
  try {
    if (opts.onlyUserIds && !opts.onlyUserIds.length) return { count: 0 };
    let query = admin.from("profiles").select("id").eq("active", true);
    if (opts.excludeUserId) query = query.neq("id", opts.excludeUserId);
    if (opts.onlyUserId) query = query.eq("id", opts.onlyUserId);
    if (opts.onlyUserIds) query = query.in("id", opts.onlyUserIds);
    const { data: users, error } = await query;
    if (error) throw error;
    if (!users?.length) return { count: 0 };

    let repeated = new Set<string>();
    if (opts.collapseRepeats && payload.tag) {
      const { data: same } = await admin
        .from("notifications")
        .select("user_id")
        .in(
          "user_id",
          users.map((u) => u.id),
        )
        .eq("tag", payload.tag)
        .eq("title", payload.title)
        .eq("body", payload.body)
        .eq("hidden", false)
        .is("read_at", null);
      repeated = new Set((same ?? []).map((r) => r.user_id as string));
    }

    const rows = users.map((u) => ({ user_id: u.id, title: payload.title, body: payload.body, url: payload.url ?? null }));
    const { error: insErr } = await admin
      .from("notifications")
      .insert(rows.map((r) => ({ ...r, pushed: false, tag: payload.tag ?? null, hidden: repeated.has(r.user_id) })));
    if (insErr) {
      console.error("[push] kuyruğa yazılamadı", insErr);
      // Kuyruk sütunları yoksa (SQL henüz çalıştırılmadı) bildirim kutusuna eski biçimde yaz; telefona hemen gönderilir.
      if (insErr.code === "PGRST204" || insErr.code === "42703") {
        const { error: legacyErr } = await admin.from("notifications").insert(rows);
        if (legacyErr) console.error("[push] bildirim kutusuna yazılamadı", legacyErr);
      }
      return null;
    }
    return { count: users.length };
  } catch (err) {
    console.error("[push] bildirim kutusuna yazılamadı", err);
    return null;
  }
}
