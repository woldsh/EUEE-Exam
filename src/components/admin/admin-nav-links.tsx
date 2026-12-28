"use client";

import Link from "next/link";
import { useTelegramAuth } from "@/components/auth/telegram-auth-provider";

export function AdminNavLinks({ variant }: { variant: "desktop" | "mobile" }) {
  const { status, user } = useTelegramAuth();
  if (status !== "authenticated" || !user.isAdmin) return null;

  if (variant === "desktop") return <Link href="/admin" className="nav-link">Admin</Link>;
  return <Link href="/admin" className="mobile-link"><span aria-hidden="true">⚙</span>Admin</Link>;
}
