"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { StreamSlug } from "@/lib/streams";

type ActivePromo = {
  code: string;
  kind: "discount_percent" | "discount_fixed" | "free_trial";
  discountValue: number;
  trialDays: number;
  stream: "natural-science" | "social-science" | "both";
  note: string | null;
  remainingUses: number | null;
  expiresAt: string | null;
};

export function PromoOfferStrip({ stream }: { stream?: StreamSlug }) {
  const [promos, setPromos] = useState<ActivePromo[]>([]);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    let active = true;
    void fetch("/api/promo-codes/active", { cache: "no-store" })
      .then((res) => (res.ok ? (res.json() as Promise<{ promos?: ActivePromo[] }>) : null))
      .then((body) => {
        if (active && body?.promos) setPromos(body.promos);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const hasTimed = promos.some((p) => Boolean(p.expiresAt));
    if (!hasTimed) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [promos]);

  const promo = promos.find((p) => {
    if (p.expiresAt && Date.parse(p.expiresAt) <= nowMs) return false;
    if (stream && p.stream !== "both" && p.stream !== stream) return false;
    return true;
  });

  if (!promo) return null;

  const badge =
    promo.kind === "free_trial"
      ? `${promo.trialDays}D FREE`
      : promo.kind === "discount_percent"
        ? `${promo.discountValue}% OFF`
        : `-${promo.discountValue} ETB`;

  let timeLeft: string | null = null;
  if (promo.expiresAt) {
    const diff = Date.parse(promo.expiresAt) - nowMs;
    if (diff > 0) {
      const totalSec = Math.floor(diff / 1000);
      const d = Math.floor(totalSec / 86400);
      const h = Math.floor((totalSec % 86400) / 3600);
      const m = Math.floor((totalSec % 3600) / 60);
      const s = totalSec % 60;
      timeLeft = d > 0 ? `${d}d ${h}h` : h > 0 ? `${h}h ${m}m ${s}s` : `${m}m ${s}s`;
    }
  }

  const query = new URLSearchParams({ promo: promo.code });
  if (stream) query.set("stream", stream);

  return (
    <Link href={`/subscribe?${query.toString()}`} className="promo-strip-card" aria-label={`Claim ${badge} with code ${promo.code}`}>
      <span className="sub-promo-signal-badge">{badge}</span>
      <span className="promo-strip-copy">
        <strong>
          {promo.kind === "free_trial" ? "Free trial:" : "Limited offer:"} <code>{promo.code}</code>
        </strong>
        <small>
          {timeLeft ? `⏱ ${timeLeft} left` : promo.note || "Tap to unlock now"}
          {promo.remainingUses !== null ? ` · ${promo.remainingUses} left` : ""}
        </small>
      </span>
      <span className="promo-strip-cta" aria-hidden="true">Claim →</span>
    </Link>
  );
}
