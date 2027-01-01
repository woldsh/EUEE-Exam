"use client";

import { useLanguage } from "@/components/providers/language-provider";

export function LoadingState({ label = "Loading your learning space…" }: { label?: string }) {
  const { t } = useLanguage();
  return <div className="state-card" role="status"><span className="spinner" />{t(label)}</div>;
}

export function ErrorState({ message = "Something went wrong. Please try again." }: { message?: string }) {
  const { t } = useLanguage();
  return <div className="state-card error-state" role="alert"><span className="state-symbol">!</span><div><strong>{t("We couldn’t load this")}</strong><p>{t(message)}</p></div></div>;
}

export function EmptyState({ title, message }: { title: string; message: string }) {
  const { t } = useLanguage();
  return <div className="state-card empty-state"><span className="empty-icon" aria-hidden="true">✦</span><div><strong>{t(title)}</strong><p>{t(message)}</p></div></div>;
}
