"use client";

import { useTelegramAuth } from "@/components/auth/telegram-auth-provider";

export function UserMenu() {
  const auth = useTelegramAuth();
  if (auth.status !== "authenticated") return null;

  return (
    <div className="user-menu">
      <span className="user-name">{auth.user.displayName}</span>
      <button className="sign-out-button" type="button" onClick={() => void auth.signOut()}>Sign out</button>
    </div>
  );
}
