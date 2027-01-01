"use client";

import { useCallback, useEffect, useState } from "react";
import { readSyncQueue, removeSyncOperation } from "@/lib/offline/db";

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

export function OfflineProvider({ children }: { children: React.ReactNode }) {
  const [online, setOnline] = useState(true);
  const [pendingCount, setPendingCount] = useState(0);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  const refreshPending = useCallback(async () => {
    try {
      setPendingCount((await readSyncQueue()).length);
    } catch {
      setPendingCount(0);
    }
  }, []);

  const syncPending = useCallback(async () => {
    if (!navigator.onLine) return;
    const queue = await readSyncQueue();
    setPendingCount(queue.length);

    for (const operation of queue) {
      try {
        if (operation.type === "practice-answer") {
          const response = await fetch(
            `/api/practice/sessions/${operation.attemptId}/answers/${operation.questionId}`,
            {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ selectedAnswer: operation.selectedAnswer }),
            },
          );
          if (!response.ok) continue;
        } else {
          const response = await fetch(`/api/practice/sessions/${operation.attemptId}/complete`, {
            method: "POST",
          });
          if (!response.ok) continue;
        }
        await removeSyncOperation(operation.id);
      } catch {
        break;
      }
    }
    await refreshPending();
  }, [refreshPending]);

  useEffect(() => {
    function updateConnection() {
      setOnline(navigator.onLine);
      if (navigator.onLine) void syncPending();
    }
    setOnline(navigator.onLine);
    void refreshPending();
    window.addEventListener("online", updateConnection);
    window.addEventListener("offline", updateConnection);
    void syncPending();

    if ("serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }
    function handleInstallPrompt(event: Event) {
      event.preventDefault();
      setInstallPrompt(event as BeforeInstallPromptEvent);
    }
    window.addEventListener("beforeinstallprompt", handleInstallPrompt);
    return () => {
      window.removeEventListener("online", updateConnection);
      window.removeEventListener("offline", updateConnection);
      window.removeEventListener("beforeinstallprompt", handleInstallPrompt);
    };
  }, [refreshPending, syncPending]);

  async function installApp() {
    if (!installPrompt) return;
    await installPrompt.prompt();
    await installPrompt.userChoice;
    setInstallPrompt(null);
  }

  return (
    <>
      {(!online || pendingCount > 0 || installPrompt) ? (
        <div className="offline-status" role="status">
          <span>{!online ? "Offline" : pendingCount > 0 ? `Syncing ${pendingCount} item${pendingCount === 1 ? "" : "s"}` : "Online"}</span>
          {installPrompt ? <button type="button" onClick={() => void installApp()}>Install app</button> : null}
        </div>
      ) : null}
      {children}
    </>
  );
}
