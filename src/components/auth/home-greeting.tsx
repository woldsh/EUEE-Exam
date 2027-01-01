"use client";

import { useTelegramAuth } from "@/components/auth/telegram-auth-provider";
import { useLanguage } from "@/components/providers/language-provider";

export function HomeGreeting() {
  const auth = useTelegramAuth();
  const { t } = useLanguage();
  const firstName = auth.status === "authenticated" ? auth.user.displayName.split(" ")[0] : "";
  return (
    <>
      <p className="eyebrow">{t("Your study space")}</p>
      <h1>{firstName ? <>{t("Welcome back,")} <span>{firstName}.</span></> : <>{t("Make every study session count.")}</>}</h1>
      <p className="welcome-copy">{t("A clear, calm place to prepare for the Ethiopian University Entrance Examination.")}</p>
    </>
  );
}
