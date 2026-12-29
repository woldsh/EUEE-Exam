import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/require-user";
import { isPaymentMethod } from "@/lib/subscriptions";
import { getAdminTelegramIds } from "@/lib/telegram-payments";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function POST(request: Request) {
  const check = await requireUser();
  if (!check.ok) return check.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  if (!isRecord(body)) {
    return NextResponse.json({ error: "Invalid withdrawal payload." }, { status: 400 });
  }

  const amount = typeof body.amount === "number" ? body.amount : Number(body.amount);
  if (!Number.isFinite(amount) || amount < 50) {
    return NextResponse.json({ error: "Minimum withdrawal amount is ETB 50.00." }, { status: 400 });
  }

  if (!isPaymentMethod(body.payoutMethod)) {
    return NextResponse.json({ error: "Choose Telebirr or CBE as payout method." }, { status: 400 });
  }

  const accountDetails = typeof body.accountDetails === "string" ? body.accountDetails.trim() : "";
  if (accountDetails.length < 6 || accountDetails.length > 100) {
    return NextResponse.json({ error: "Enter a valid phone or account number." }, { status: 400 });
  }

  const { admin, userId } = check.context;
  const [earningsRes, withdrawalsRes, profileRes] = await Promise.all([
    admin.from("referral_earnings").select("amount_etb").eq("referrer_id", userId),
    admin.from("withdrawal_requests").select("amount_etb, status").eq("user_id", userId),
    admin.from("users").select("display_name, username, telegram_id").eq("id", userId).maybeSingle(),
  ]);

  if (earningsRes.error || withdrawalsRes.error) {
    return NextResponse.json(
      { error: "Referral wallet is temporarily unavailable. Please try again shortly." },
      { status: 503 },
    );
  }

  const totalEarned = (earningsRes.data ?? []).reduce((s, r) => s + Number(r.amount_etb || 0), 0);
  const committed = (withdrawalsRes.data ?? [])
    .filter((w) => w.status === "pending" || w.status === "paid")
    .reduce((s, w) => s + Number(w.amount_etb || 0), 0);
  const available = Number((totalEarned - committed).toFixed(2));

  if (amount > available) {
    return NextResponse.json(
      { error: `Insufficient available balance (ETB ${available.toFixed(2)}).` },
      { status: 400 },
    );
  }

  const { data, error } = await admin
    .from("withdrawal_requests")
    .insert({
      user_id: userId,
      wallet: "referral",
      amount_etb: Number(amount.toFixed(2)),
      payout_method: body.payoutMethod,
      account_details: accountDetails,
      status: "pending",
    })
    .select("id, amount_etb, payout_method, account_details, status, created_at")
    .single();

  if (error || !data) {
    return NextResponse.json({ error: "Could not submit withdrawal request." }, { status: 503 });
  }

  // Notify admin on Telegram (non-fatal if Telegram isn't reachable).
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  const adminIds = getAdminTelegramIds();
  if (botToken && adminIds.length) {
    const studentName = profileRes.data?.display_name || "Student";
    const text = [
      "💸 NEW WITHDRAWAL REQUEST",
      "",
      `Student: ${studentName} (${profileRes.data?.telegram_id ?? "—"})`,
      `Amount: ${Number(data.amount_etb).toFixed(2)} ETB`,
      `Method: ${data.payout_method.toUpperCase()}`,
      `Account: ${data.account_details}`,
    ].join("\n");

    for (const adminId of adminIds) {
      await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chat_id: adminId, text }),
        cache: "no-store",
      }).catch(() => undefined);
    }
  }

  return NextResponse.json(
    { withdrawal: data, message: "Withdrawal request submitted! An admin will review it shortly." },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
}
