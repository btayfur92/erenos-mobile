"use client";

import { useEffect } from "react";
import { markNotificationsRead } from "@/app/(app)/actions";

/** Bildirimler sayfası açılınca okunmamışları okundu yapar ve zil rozetini sıfırlar. */
export function MarkNotificationsRead() {
  useEffect(() => {
    markNotificationsRead().catch(() => {});
  }, []);
  return null;
}
