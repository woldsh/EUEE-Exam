"use client";

import { useTelegramAuth } from "@/components/auth/telegram-auth-provider";

export function HomeGreeting() {
  const auth = useTelegramAuth();
  const firstName = auth.status === "authenticated" ? auth.user.displayName.split(" ")[0] : "";

  return (
    <>
      <p className="eyebrow">YOUR STUDY SPACE</p>
      <h1>{firstName ? <>Welcome back, <span>{firstName}.</span></> : <>Make every study session <span>count.</span></>}</h1>
      <p className="welcome-copy">A clear, calm place to prepare for the Ethiopian University Entrance Examination.</p>
    </>
  );
}
