"use client";

import { useCallback, useEffect, useState } from "react";
import { getMockEventStatus } from "@/lib/growth";
import { getStreamLabel, STREAM_OPTIONS } from "@/lib/streams";
import type { AcademicStream } from "@/lib/supabase/database.types";

type SubjectRef = { id: string; name: string; slug: string };
type ExamRef = { id: string; name: string; year: number };

type PromoRow = {
  id: string;
  code: string;
  kind: "discount_percent" | "discount_fixed" | "free_trial";
  discount_value: number;
  trial_days: number;
  stream: AcademicStream;
  max_uses: number | null;
  used_count: number;
  expires_at: string | null;
  is_active: boolean;
  note: string | null;
};

type MockEventRow = {
  id: string;
  title: string;
  description: string | null;
  stream: AcademicStream;
  subjectName: string;
  examLabel: string;
  starts_at: string;
  ends_at: string;
  duration_minutes: number;
  participantsCount: number;
  notified_at: string | null;
};

type QuizPostRow = {
  id: string;
  channel_username: string;
  telegram_message_id: number | null;
  posted_at: string;
};

export function AdminGrowthPanel({
  subjects,
  exams,
}: {
  subjects: SubjectRef[];
  exams: ExamRef[];
}) {
  const [promos, setPromos] = useState<PromoRow[]>([]);
  const [events, setEvents] = useState<MockEventRow[]>([]);
  const [quizPosts, setQuizPosts] = useState<QuizPostRow[]>([]);
  const [quizChannel, setQuizChannel] = useState("@EUEEExam");
  const [notice, setNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  // Promo form
  const [code, setCode] = useState("");
  const [kind, setKind] = useState<"discount_percent" | "discount_fixed" | "free_trial">("discount_percent");
  const [discountValue, setDiscountValue] = useState("20");
  const [trialDays, setTrialDays] = useState("7");
  const [promoStream, setPromoStream] = useState<AcademicStream>("both");
  const [maxUses, setMaxUses] = useState("");
  const [promoDuration, setPromoDuration] = useState("24h");
  const [promoCustomExpiry, setPromoCustomExpiry] = useState("");
  const [promoNote, setPromoNote] = useState("");
  const [savingPromo, setSavingPromo] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Mock exam form
  const [mockTitle, setMockTitle] = useState("");
  const [mockDesc, setMockDesc] = useState("");
  const [mockStream, setMockStream] = useState<AcademicStream>("both");
  const [mockSubjectId, setMockSubjectId] = useState(subjects[0]?.id ?? "");
  const [mockExamId, setMockExamId] = useState(exams[0]?.id ?? "");
  const [mockStartsAt, setMockStartsAt] = useState("");
  const [mockEndsAt, setMockEndsAt] = useState("");
  const [mockDuration, setMockDuration] = useState("120");
  const [savingMock, setSavingMock] = useState(false);
  const [notifyingEventId, setNotifyingEventId] = useState<string | null>(null);

  // Daily quiz
  const [quizCourseSlug, setQuizCourseSlug] = useState("");
  const [postingQuiz, setPostingQuiz] = useState(false);

  const loadAll = useCallback(async () => {
    const [pRes, mRes, qRes] = await Promise.all([
      fetch("/api/admin/promo-codes", { cache: "no-store" }).catch(() => null),
      fetch("/api/admin/mock-exams", { cache: "no-store" }).catch(() => null),
      fetch("/api/admin/daily-quiz", { cache: "no-store" }).catch(() => null),
    ]);
    if (pRes?.ok) {
      const p = (await pRes.json()) as { promoCodes?: PromoRow[] };
      setPromos(p.promoCodes ?? []);
    }
    if (mRes?.ok) {
      const m = (await mRes.json()) as { events?: MockEventRow[] };
      setEvents(m.events ?? []);
    }
    if (qRes?.ok) {
      const q = (await qRes.json()) as { posts?: QuizPostRow[]; channel?: string };
      setQuizPosts(q.posts ?? []);
      if (q.channel) setQuizChannel(q.channel);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void Promise.all([
      fetch("/api/admin/promo-codes", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
      fetch("/api/admin/mock-exams", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
      fetch("/api/admin/daily-quiz", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
    ]).then(([p, m, q]) => {
      if (!active) return;
      if (p?.promoCodes) setPromos(p.promoCodes as PromoRow[]);
      if (m?.events) setEvents(m.events as MockEventRow[]);
      if (q?.posts) setQuizPosts(q.posts as QuizPostRow[]);
      if (q?.channel) setQuizChannel(String(q.channel));
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  function computePromoExpiresAt(): string | null {
    const now = Date.now();
    if (promoDuration === "none") return null;
    if (promoDuration === "custom") {
      return promoCustomExpiry ? new Date(promoCustomExpiry).toISOString() : null;
    }
    const hoursMap: Record<string, number> = {
      "1h": 1,
      "6h": 6,
      "12h": 12,
      "24h": 24,
      "3d": 72,
      "7d": 168,
      "30d": 720,
    };
    const hrs = hoursMap[promoDuration];
    return hrs ? new Date(now + hrs * 60 * 60 * 1000).toISOString() : null;
  }

  function formatPromoTimeLeft(iso: string | null): string | null {
    if (!iso) return null;
    const diffMs = Date.parse(iso) - nowMs;
    if (Number.isNaN(diffMs)) return null;
    if (diffMs <= 0) return "Expired";
    const totalMin = Math.floor(diffMs / 60000);
    const days = Math.floor(totalMin / 1440);
    const hours = Math.floor((totalMin % 1440) / 60);
    const mins = totalMin % 60;
    if (days > 0) return `Ends in ${days}d ${hours}h`;
    if (hours > 0) return `Ends in ${hours}h ${mins}m`;
    return `Ends in ${Math.max(1, mins)}m`;
  }

  async function handleCreatePromo(e: React.FormEvent) {
    e.preventDefault();
    setSavingPromo(true);
    setNotice(null);
    try {
      const expiresAt = computePromoExpiresAt();
      const res = await fetch("/api/admin/promo-codes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code,
          kind,
          discountValue: Number.parseInt(discountValue, 10) || 0,
          trialDays: Number.parseInt(trialDays, 10) || 0,
          stream: promoStream,
          maxUses: maxUses.trim() ? Number.parseInt(maxUses, 10) : null,
          expiresAt,
          note: promoNote.trim() || null,
        }),
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(body.error ?? "Could not create code.");
      setCode("");
      setPromoNote("");
      setMaxUses("");
      setPromoCustomExpiry("");
      setNotice({ kind: "ok", text: expiresAt ? `Promo code created! Active until ${new Date(expiresAt).toLocaleString()}.` : "Promo code created!" });
      await loadAll();
    } catch (err) {
      setNotice({ kind: "error", text: err instanceof Error ? err.message : "Could not create code." });
    } finally {
      setSavingPromo(false);
    }
  }

  async function togglePromo(p: PromoRow) {
    const res = await fetch(`/api/admin/promo-codes/${p.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isActive: !p.is_active }),
    });
    if (res.ok) await loadAll();
  }

  async function deletePromo(id: string) {
    const res = await fetch(`/api/admin/promo-codes/${id}`, { method: "DELETE" });
    if (res.ok) await loadAll();
  }

  async function handleCreateMock(e: React.FormEvent) {
    e.preventDefault();
    setSavingMock(true);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/mock-exams", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: mockTitle,
          description: mockDesc,
          stream: mockStream,
          subjectId: mockSubjectId || subjects[0]?.id,
          examId: mockExamId || exams[0]?.id,
          startsAt: mockStartsAt,
          endsAt: mockEndsAt,
          durationMinutes: Number.parseInt(mockDuration, 10) || 120,
        }),
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(body.error ?? "Could not schedule mock exam.");
      setMockTitle("");
      setMockDesc("");
      setNotice({ kind: "ok", text: "Live mock exam scheduled! Tap Notify to broadcast to students." });
      await loadAll();
    } catch (err) {
      setNotice({ kind: "error", text: err instanceof Error ? err.message : "Could not schedule event." });
    } finally {
      setSavingMock(false);
    }
  }

  async function notifyMockEvent(id: string) {
    setNotifyingEventId(id);
    setNotice(null);
    try {
      const res = await fetch(`/api/admin/mock-exams/${id}`, { method: "POST" });
      const body = (await res.json()) as { sent?: number; total?: number; error?: string };
      if (!res.ok) throw new Error(body.error ?? "Broadcast failed.");
      setNotice({ kind: "ok", text: `Notified ${body.sent ?? 0} of ${body.total ?? 0} students on Telegram!` });
      await loadAll();
    } catch (err) {
      setNotice({ kind: "error", text: err instanceof Error ? err.message : "Notification failed." });
    } finally {
      setNotifyingEventId(null);
    }
  }

  async function deleteMockEvent(id: string) {
    const res = await fetch(`/api/admin/mock-exams/${id}`, { method: "DELETE" });
    if (res.ok) await loadAll();
  }

  async function postQuizNow() {
    setPostingQuiz(true);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/daily-quiz", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          channelUsername: quizChannel.trim() || "@EUEEExam",
          subjectSlug: quizCourseSlug || undefined,
        }),
      });
      const body = (await res.json()) as { subjectName?: string; channel?: string; error?: string };
      if (!res.ok) throw new Error(body.error ?? "Could not post daily quiz.");
      setNotice({ kind: "ok", text: `Posted ${body.subjectName ?? ""} quiz poll to ${body.channel ?? quizChannel}!` });
      await loadAll();
    } catch (err) {
      setNotice({ kind: "error", text: err instanceof Error ? err.message : "Could not post quiz." });
    } finally {
      setPostingQuiz(false);
    }
  }

  return (
    <div className="growth-stack">
      {notice ? (
        <p className={`admin-notice${notice.kind === "error" ? " is-error" : ""}`} role="status">
          {notice.text}
        </p>
      ) : null}

      {/* 1. PROMO / COUPON CODES */}
      <section className="admin-panel">
        <div className="admin-panel-heading">
          <div>
            <p className="eyebrow">PROMOTIONS &amp; TRIALS</p>
            <h2>Coupon / promo codes</h2>
          </div>
          <span className="admin-muted">{promos.length} codes</span>
        </div>
        <p className="admin-panel-copy">
          Create discount codes (e.g. <code>EUEE50</code>, <code>CLASS2026</code>) or instant free-trial codes (e.g. 7 days free).
        </p>

        <form className="admin-course-form" onSubmit={(e) => void handleCreatePromo(e)}>
          <label className="admin-field">
            <span>Code</span>
            <input
              type="text"
              required
              placeholder="EUEE50"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
            />
          </label>
          <label className="admin-field">
            <span>Type</span>
            <select value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
              <option value="discount_percent">% Discount</option>
              <option value="discount_fixed">Fixed ETB Off</option>
              <option value="free_trial">Free Trial (days)</option>
            </select>
          </label>
          {kind === "free_trial" ? (
            <label className="admin-field">
              <span>Trial days</span>
              <input type="number" min={1} max={365} value={trialDays} onChange={(e) => setTrialDays(e.target.value)} />
            </label>
          ) : (
            <label className="admin-field">
              <span>{kind === "discount_percent" ? "Percent off (%)" : "Amount off (ETB)"}</span>
              <input
                type="number"
                min={1}
                max={kind === "discount_percent" ? 99 : 10000}
                value={discountValue}
                onChange={(e) => setDiscountValue(e.target.value)}
              />
            </label>
          )}
          <label className="admin-field">
            <span>Stream</span>
            <select value={promoStream} onChange={(e) => setPromoStream(e.target.value as AcademicStream)}>
              {STREAM_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </label>
          <label className="admin-field">
            <span>Max uses (optional)</span>
            <input type="number" min={1} placeholder="Unlimited" value={maxUses} onChange={(e) => setMaxUses(e.target.value)} />
          </label>
          <label className="admin-field">
            <span>Expires after</span>
            <select value={promoDuration} onChange={(e) => setPromoDuration(e.target.value)}>
              <option value="24h">24 hours (1 day)</option>
              <option value="1h">1 hour</option>
              <option value="6h">6 hours</option>
              <option value="12h">12 hours</option>
              <option value="3d">3 days</option>
              <option value="7d">7 days (1 week)</option>
              <option value="30d">30 days (1 month)</option>
              <option value="custom">Custom date &amp; time…</option>
              <option value="none">No expiry</option>
            </select>
          </label>
          {promoDuration === "custom" ? (
            <label className="admin-field">
              <span>Custom expiry date &amp; time</span>
              <input
                type="datetime-local"
                required
                value={promoCustomExpiry}
                onChange={(e) => setPromoCustomExpiry(e.target.value)}
              />
            </label>
          ) : null}
          <label className="admin-field">
            <span>Campaign note (optional)</span>
            <input type="text" placeholder="School rep / Telegram" value={promoNote} onChange={(e) => setPromoNote(e.target.value)} />
          </label>
          <button type="submit" className="practice-primary-button admin-submit-btn" disabled={savingPromo}>
            {savingPromo ? "Creating…" : "+ Create promo code"}
          </button>
        </form>

        {promos.length > 0 ? (
          <div className="admin-card-list">
            {promos.map((p) => (
              <article className="admin-item-card" key={p.id}>
                <div className="admin-item-head">
                  <div>
                    <strong><code>{p.code}</code></strong>
                    <small>
                      {p.kind === "free_trial"
                        ? `${p.trial_days} days free trial`
                        : p.kind === "discount_percent"
                          ? `${p.discount_value}% discount`
                          : `ETB ${p.discount_value} off`}{" "}
                      · {getStreamLabel(p.stream)} · {p.used_count}/{p.max_uses ?? "∞"} used
                      {p.expires_at ? ` · ⏱ ${formatPromoTimeLeft(p.expires_at)}` : " · No expiry"}
                      {p.note ? ` · ${p.note}` : ""}
                    </small>
                  </div>
                  <div className="admin-row-actions">
                    <button type="button" className="admin-action" onClick={() => void togglePromo(p)}>
                      {p.is_active ? "Disable" : "Enable"}
                    </button>
                    <button type="button" className="admin-action admin-action-danger" onClick={() => void deletePromo(p.id)}>
                      Delete
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <p className="admin-empty-box">No promo codes yet.</p>
        )}
      </section>

      {/* 2. LIVE SCHEDULED MOCK EXAMS */}
      <section className="admin-panel">
        <div className="admin-panel-heading">
          <div>
            <p className="eyebrow">BOT-WIDE EVENTS</p>
            <h2>Live scheduled mock exams</h2>
          </div>
          <span className="admin-muted">{events.length} events</span>
        </div>
        <p className="admin-panel-copy">
          Schedule timed weekly exams. Student scores stay locked until the window closes, then national ranks &amp; percentiles publish automatically.
        </p>

        <form className="admin-course-form" onSubmit={(e) => void handleCreateMock(e)}>
          <label className="admin-field">
            <span>Event title</span>
            <input type="text" required placeholder="Sunday National Economics Mock" value={mockTitle} onChange={(e) => setMockTitle(e.target.value)} />
          </label>
          <label className="admin-field">
            <span>Stream</span>
            <select value={mockStream} onChange={(e) => setMockStream(e.target.value as AcademicStream)}>
              {STREAM_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </label>
          <label className="admin-field">
            <span>Course</span>
            <select value={mockSubjectId || subjects[0]?.id || ""} onChange={(e) => setMockSubjectId(e.target.value)}>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </label>
          <label className="admin-field">
            <span>Exam paper</span>
            <select value={mockExamId || exams[0]?.id || ""} onChange={(e) => setMockExamId(e.target.value)}>
              {exams.map((ex) => (
                <option key={ex.id} value={ex.id}>{ex.year} {ex.name}</option>
              ))}
            </select>
          </label>
          <label className="admin-field">
            <span>Opens at</span>
            <input type="datetime-local" required value={mockStartsAt} onChange={(e) => setMockStartsAt(e.target.value)} />
          </label>
          <label className="admin-field">
            <span>Closes at (results publish)</span>
            <input type="datetime-local" required value={mockEndsAt} onChange={(e) => setMockEndsAt(e.target.value)} />
          </label>
          <label className="admin-field">
            <span>Duration (min)</span>
            <input type="number" min={10} max={360} value={mockDuration} onChange={(e) => setMockDuration(e.target.value)} />
          </label>
          <label className="admin-field">
            <span>Description (optional)</span>
            <input type="text" placeholder="Short note for students" value={mockDesc} onChange={(e) => setMockDesc(e.target.value)} />
          </label>
          <button type="submit" className="practice-primary-button admin-submit-btn" disabled={savingMock}>
            {savingMock ? "Scheduling…" : "+ Schedule mock exam"}
          </button>
        </form>

        {events.length > 0 ? (
          <div className="admin-card-list">
            {events.map((ev) => {
              const status = getMockEventStatus(ev.starts_at, ev.ends_at);
              return (
                <article className="admin-item-card" key={ev.id}>
                  <div className="admin-item-head">
                    <div>
                      <strong>{ev.title}</strong>
                      <small>
                        {status.toUpperCase()} · {ev.subjectName} ({ev.examLabel}) · {ev.participantsCount} joined · {ev.duration_minutes} min
                      </small>
                    </div>
                    <div className="admin-row-actions">
                      <button
                        type="button"
                        className="admin-action admin-action-approve"
                        disabled={notifyingEventId === ev.id}
                        onClick={() => void notifyMockEvent(ev.id)}
                      >
                        {notifyingEventId === ev.id ? "Sending…" : ev.notified_at ? "Re-notify bot" : "📢 Notify bot"}
                      </button>
                      <button type="button" className="admin-action admin-action-danger" onClick={() => void deleteMockEvent(ev.id)}>
                        Delete
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <p className="admin-empty-box">No mock exam events scheduled yet.</p>
        )}
      </section>

      {/* 3. DAILY CHANNEL QUIZ & INLINE BOT MODE */}
      <section className="admin-panel">
        <div className="admin-panel-heading">
          <div>
            <p className="eyebrow">VIRAL CHANNEL QUIZ</p>
            <h2>Daily question &amp; inline quiz mode</h2>
          </div>
        </div>
        <p className="admin-panel-copy">
          Post a Telegram quiz poll directly to your channel with a <strong>&ldquo;Practice full exam&rdquo;</strong> button. Make sure <code>@EUEE_ExamBot</code> is an admin of the channel.
        </p>

        <div className="admin-course-form">
          <label className="admin-field">
            <span>Channel username</span>
            <input type="text" value={quizChannel} onChange={(e) => setQuizChannel(e.target.value)} placeholder="@EUEEExam" />
          </label>
          <label className="admin-field">
            <span>Course filter (optional)</span>
            <select value={quizCourseSlug} onChange={(e) => setQuizCourseSlug(e.target.value)}>
              <option value="">Any course (random fresh)</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.slug}>{s.name}</option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="practice-primary-button admin-submit-btn"
            disabled={postingQuiz}
            onClick={() => void postQuizNow()}
          >
            {postingQuiz ? "Posting poll…" : "📢 Post daily quiz now"}
          </button>
        </div>

        <div className="admin-price-editor backup-cron-card">
          <div className="admin-price-editor-head">
            <strong>Inline Bot Quiz Mode enabled</strong>
            <small className="admin-muted">
              Students can type <code>@EUEE_ExamBot economics</code> in any Telegram chat to share an instant EUEE quiz question with a spoiler answer. Run <code>npm run telegram:webhook:set</code> once and enable Inline Mode in <code>@BotFather</code> (<code>/setinline</code>).
            </small>
          </div>
        </div>

        {quizPosts.length > 0 ? (
          <div className="ana-mini-list" style={{ marginTop: 12 }}>
            {quizPosts.slice(0, 6).map((p) => (
              <div className="ana-mini-row" key={p.id}>
                <div>
                  <strong>{p.channel_username}</strong>
                  <small>Posted {new Date(p.posted_at).toLocaleString()}</small>
                </div>
                <span className="admin-status is-free-pill">Msg #{p.telegram_message_id ?? "—"}</span>
              </div>
            ))}
          </div>
        ) : null}
      </section>
    </div>
  );
}
