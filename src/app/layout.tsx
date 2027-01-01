import type { Metadata } from "next";
import Script from "next/script";
import { Geist } from "next/font/google";
import { TelegramAuthProvider } from "@/components/auth/telegram-auth-provider";
import { AppShell } from "@/components/layout/app-shell";
import { ThemeProvider } from "@/components/providers/theme-provider";
import { OfflineProvider } from "@/components/offline/offline-provider";
import "katex/dist/katex.min.css";
import "./globals.css";

const geist = Geist({ subsets: ["latin"], variable: "--font-geist" });

export const metadata: Metadata = {
  title: "EUEE Exam | Learn with confidence",
  description: "A focused study space for Ethiopian university entrance exam preparation.",
};

export default function RootLayout({ children }: Readonly<{ children: import("react").ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning className={geist.variable}>
      <body>
        <Script src="https://telegram.org/js/telegram-web-app.js" strategy="beforeInteractive" />
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
          <TelegramAuthProvider>
            <OfflineProvider>
              <AppShell>{children}</AppShell>
            </OfflineProvider>
          </TelegramAuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
