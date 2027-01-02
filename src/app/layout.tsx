import type { Metadata } from "next";
import { Suspense } from "react";
import Script from "next/script";
import { Geist } from "next/font/google";
import { TelegramAuthProvider } from "@/components/auth/telegram-auth-provider";
import { AppShell } from "@/components/layout/app-shell";
import { OfflineProvider } from "@/components/offline/offline-provider";
import "katex/dist/katex.min.css";
import "./globals.css";

const geist = Geist({ subsets: ["latin"], variable: "--font-geist" });

export const metadata: Metadata = {
  title: "EUEE Exam | Learn with confidence",
  description: "A focused study space for Ethiopian university entrance exam preparation.",
  icons: {
    icon: [
      { url: "/icon.svg", type: "image/svg+xml" },
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: "/icon-192.png",
  },
};

export default function RootLayout({ children }: Readonly<{ children: import("react").ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning className={geist.variable}>
      <body>
        <Script src="https://telegram.org/js/telegram-web-app.js" strategy="beforeInteractive" />
        <Suspense fallback={<div className="min-h-screen" role="status" aria-label="Loading app" />}>
          <TelegramAuthProvider>
            <OfflineProvider>
              <AppShell>{children}</AppShell>
            </OfflineProvider>
          </TelegramAuthProvider>
        </Suspense>
      </body>
    </html>
  );
}
