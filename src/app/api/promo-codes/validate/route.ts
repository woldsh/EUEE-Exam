import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/require-user";
import { computeDiscountedAmount, normalizePromoCode } from "@/lib/growth";
import { getLivePlanByCode } from "@/lib/plans-server";

export async function POST(request: Request) {
  const check = await requireUser();
  if (!check.ok) return check.response;

  let body: { code?: string; planCode?: string; stream?: string; redeemTrial?: boolean };
  try {
    body = (await request.json()) as { code?: string; planCode?: string; stream?: string; redeemTrial?: boolean };
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const code = typeof body.code === "string" ? normalizePromoCode(body.code) : "";
  if (code.length < 3) {
    return NextResponse.json({ error: "Enter a valid promo code." }, { status: 400 });
  }

  const { admin, userId } = check.context;
  const { data: promo, error } = await admin
    .from("promo_codes")
    .select("*")
    .eq("code", code)
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: "Promo codes are temporarily unavailable." }, { status: 503 });
  }
  if (!promo || !promo.is_active) {
    return NextResponse.json({ error: "This promo code is invalid or inactive." }, { status: 404 });
  }
  if (promo.expires_at && Date.parse(promo.expires_at) < Date.now()) {
    return NextResponse.json({ error: "This promo code has expired." }, { status: 400 });
  }
  if (promo.max_uses !== null && promo.used_count >= promo.max_uses) {
    return NextResponse.json({ error: "This promo code has reached its usage limit." }, { status: 400 });
  }

  const requestedStream =
    body.stream === "natural-science" || body.stream === "social-science" ? body.stream : "natural-science";
  if (promo.stream !== "both" && promo.stream !== requestedStream) {
    return NextResponse.json(
      { error: `This code only works for ${promo.stream === "natural-science" ? "Natural Science" : "Social Science"}.` },
      { status: 400 },
    );
  }

  const existingRedemption = await admin
    .from("promo_redemptions")
    .select("id")
    .eq("promo_code_id", promo.id)
    .eq("user_id", userId)
    .maybeSingle();
  if (existingRedemption.data) {
    return NextResponse.json({ error: "You have already used this promo code." }, { status: 409 });
  }

  // Instant redemption for free trial codes!
  if (promo.kind === "free_trial" && body.redeemTrial === true) {
    const startsAt = new Date();
    const expiresAt = new Date(startsAt.getTime() + promo.trial_days * 24 * 60 * 60 * 1000);
    const trialStream = promo.stream === "both" ? requestedStream : promo.stream;

    const subRes = await admin
      .from("subscription_requests")
      .insert({
        user_id: userId,
        stream: trialStream,
        plan_code: "monthly",
        plan_name: `Trial (${promo.code})`,
        amount_etb: 0,
        duration_days: promo.trial_days,
        payment_method: "telebirr",
        transaction_reference: `PROMO-${promo.code}-${Date.now().toString(36).toUpperCase()}`,
        status: "approved",
        admin_note: `Auto-activated via free trial code ${promo.code}`,
        promo_code: promo.code,
        discount_etb: 0,
        starts_at: startsAt.toISOString(),
        expires_at: expiresAt.toISOString(),
        reviewed_at: startsAt.toISOString(),
      })
      .select("id")
      .single();

    if (subRes.error) {
      return NextResponse.json({ error: "Could not activate trial access." }, { status: 503 });
    }

    await Promise.all([
      admin.from("promo_redemptions").insert({
        promo_code_id: promo.id,
        user_id: userId,
        subscription_request_id: subRes.data.id,
        discount_etb: 0,
        trial_days_granted: promo.trial_days,
      }),
      admin.from("promo_codes").update({ used_count: promo.used_count + 1 }).eq("id", promo.id),
    ]);

    return NextResponse.json({
      activated: true,
      code: promo.code,
      trialDays: promo.trial_days,
      stream: trialStream,
      expiresAt: expiresAt.toISOString(),
      message: `🎉 ${promo.trial_days}-day free trial activated! Enjoy full access.`,
    });
  }

  const plan = body.planCode ? await getLivePlanByCode(admin, body.planCode) : null;
  const pricing = plan
    ? computeDiscountedAmount(plan.amountEtb, promo.kind, promo.discount_value)
    : null;

  return NextResponse.json({
    valid: true,
    code: promo.code,
    kind: promo.kind,
    discountValue: promo.discount_value,
    trialDays: promo.trial_days,
    stream: promo.stream,
    note: promo.note,
    ...(pricing && plan ? { baseEtb: plan.amountEtb, finalEtb: pricing.finalEtb, discountEtb: pricing.discountEtb } : {}),
  });
}
