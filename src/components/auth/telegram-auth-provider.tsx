"use client";

import { createContext, useContext, useEffect, useState } from "react";
import type { ReactNode } from "react";
import type { TelegramSessionUser } from "@/lib/supabase/database.types";
import { cacheAuthUser, clearCachedAuthUser, readCachedAuthUser } from "@/lib/offline/db";

type AuthState =
  | { status: "loading"; user: null; error: null }
  | { status: "unauthenticated"; user: null; error: null }
  | { status: "authenticated"; user: TelegramSessionUser; error: null }
  | { status: "error"; user: null; error: string };

type TelegramAuthContextValue = AuthState & {
  retry: () => void;
  signOut: () => Promise<void>;
};

const TelegramAuthContext = createContext<TelegramAuthContextValue | null>(null);

export function TelegramAuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: "loading", user: null, error: null });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    const update = (next: AuthState) => {
      if (active) setState(next);
    };

    async function bootstrap() {
      try {
        const webApp = window.Telegram?.WebApp;
        webApp?.ready();
        webApp?.expand();

        const sessionResponse = await fetch("/api/auth/session", { cache: "no-store" });
        if (sessionResponse.ok) {
          const data = (await sessionResponse.json()) as { user: TelegramSessionUser };
          await cacheAuthUser(data.user);
          update({ status: "authenticated", user: data.user, error: null });
          return;
        }
        if (sessionResponse.status !== 401) throw new Error("Could not connect to the sign-in service.");

        const initData = webApp?.initData;
        if (!initData) {
          update({ status: "unauthenticated", user: null, error: null });
          return;
        }

        const signInResponse = await fetch("/api/auth/telegram", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ initData }),
          cache: "no-store",
        });
        if (!signInResponse.ok) throw new Error("Telegram sign-in failed. Close and reopen the Mini App, then try again.");

        const data = (await signInResponse.json()) as { user: TelegramSessionUser };
        await cacheAuthUser(data.user);
        update({ status: "authenticated", user: data.user, error: null });
      } catch (error) {
        if (!navigator.onLine) {
          const cachedUser = await readCachedAuthUser<TelegramSessionUser>();
          if (cachedUser) {
            update({ status: "authenticated", user: cachedUser, error: null });
            return;
          }
        }
        update({
          status: "error",
          user: null,
          error: error instanceof Error ? error.message : "Sign-in is temporarily unavailable.",
        });
      }
    }

    void bootstrap();
    return () => { active = false; };
  }, [attempt]);

  async function signOut() {
    try {
      await fetch("/api/auth/session", { method: "DELETE", cache: "no-store" });
    } finally {
      await clearCachedAuthUser();
      setState({ status: "unauthenticated", user: null, error: null });
    }
  }

  const value: TelegramAuthContextValue = {
    ...state,
    retry: () => setAttempt((value) => value + 1),
    signOut,
  };

  return <TelegramAuthContext.Provider value={value}>{children}</TelegramAuthContext.Provider>;
}

export function useTelegramAuth() {
  const context = useContext(TelegramAuthContext);
  if (!context) throw new Error("useTelegramAuth must be used inside TelegramAuthProvider.");
  return context;
}
