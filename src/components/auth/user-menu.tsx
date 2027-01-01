"use client";

import { useTelegramAuth } from "@/components/auth/telegram-auth-provider";
import { useLanguage } from "@/components/providers/language-provider";

export function UserMenu() {
  const auth = useTelegramAuth();
  const { t } = useLanguage();
  if (auth.status !== "authenticated") return null;

  return (
    <div className="user-menu">
      <span className="user-name">{auth.user.displayName}</span>
      <button className="sign-out-button" type="button" onClick={() => void auth.signOut()}>{t("Sign out")}</button>
    </div>
  );
}
