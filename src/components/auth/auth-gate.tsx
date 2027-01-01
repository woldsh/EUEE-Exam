"use client";

import type { ReactNode } from "react";
import { useTelegramAuth } from "@/components/auth/telegram-auth-provider";
import { ErrorState, LoadingState } from "@/components/ui/states";
import { useLanguage } from "@/components/providers/language-provider";

export function AuthGate({ children }: { children: ReactNode }) {
  const auth = useTelegramAuth();
  const { t } = useLanguage();

  if (auth.status === "loading") {
    return <div className="page-wrap"><LoadingState label={t("Checking your Telegram sign-in…")} /></div>;
  }

  if (auth.status === "error") {
    return (
      <div className="page-wrap auth-message">
        <ErrorState message={auth.error} />
        <button className="retry-button" type="button" onClick={auth.retry}>{t("Try again")}</button>
      </div>
    );
  }

  if (auth.status === "unauthenticated") {
    return (
      <div className="page-wrap auth-message">
        <p className="eyebrow">{t("TELEGRAM MINI APP")}</p>
        <h1 className="auth-title">{t("Open EUEE Exam in Telegram")}</h1>
        <p className="welcome-copy">{t("Your study space uses your verified Telegram account. Open this Mini App from the EUEE Exam bot to continue.")}</p>
      </div>
    );
  }

  return children;
}
