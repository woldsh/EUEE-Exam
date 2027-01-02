import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/require-admin";
import { normalizePromoCode, type PromoKind } from "@/lib/growth";
import { isAcademicStream } from "@/lib/streams";
import type { AcademicStream } from "@/lib/supabase/database.types";

const VALID_KINDS = new Set<PromoKind>(["discount_percent", "discount_fixed", "free_trial"]);

export async function GET() {
  const check = await requireAdmin();
  if (!check.ok) return check.response;

  const { data, error } = await check.context.admin
    .from("promo_codes")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) {
    return NextResponse.json({ error: "Promo codes table unavailable. Run the latest migration." }, { status: 503 });
  }

  return NextResponse.json({ promoCodes: data ?? [] }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const check = await requireAdmin();
  if (!check.ok) return check.response;

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const code = typeof body.code === "string" ? normalizePromoCode(body.code) : "";
  if (code.length < 3 || code.length > 32) {
    return NextResponse.json({ error: "Code must be 3–32 letters, numbers, - or _." }, { status: 400 });
  }

  const kindRaw = typeof body.kind === "string" ? body.kind : "discount_percent";
  if (!VALID_KINDS.has(kindRaw as PromoKind)) {
    return NextResponse.json({ error: "Invalid promo type." }, { status: 400 });
  }
  const kind = kindRaw as PromoKind;

  const discountValue = Number(body.discountValue ?? 0);
  const trialDays = Number(body.trialDays ?? 0);
  if (kind === "discount_percent" && (!Number.isInteger(discountValue) || discountValue < 1 || discountValue > 99)) {
    return NextResponse.json({ error: "Percent discount must be between 1 and 99." }, { status: 400 });
  }
  if (kind === "discount_fixed" && (!Number.isInteger(discountValue) || discountValue < 1 || discountValue > 10000)) {
    return NextResponse.json({ error: "Fixed discount must be at least 1 ETB." }, { status: 400 });
  }
  if (kind === "free_trial" && (!Number.isInteger(trialDays) || trialDays < 1 || trialDays > 365)) {
    return NextResponse.json({ error: "Free trial days must be between 1 and 365." }, { status: 400 });
  }

  const stream: AcademicStream = isAcademicStream(body.stream) ? body.stream : "both";
  const maxUsesRaw = body.maxUses;
  let maxUses: number | null = null;
  if (maxUsesRaw !== undefined && maxUsesRaw !== null && maxUsesRaw !== "") {
    const parsed = Number(maxUsesRaw);
    if (!Number.isInteger(parsed) || parsed < 1) {
      return NextResponse.json({ error: "Max uses must be a positive whole number or blank." }, { status: 400 });
    }
    maxUses = parsed;
  }

  let expiresAt: string | null = null;
  if (typeof body.expiresAt === "string" && body.expiresAt.trim()) {
    const ms = Date.parse(body.expiresAt.trim());
    if (Number.isNaN(ms)) {
      return NextResponse.json({ error: "Invalid expiry date." }, { status: 400 });
    }
    expiresAt = new Date(ms).toISOString();
  }

  const note = typeof body.note === "string" && body.note.trim() ? body.note.trim().slice(0, 140) : null;

  const { data, error } = await check.context.admin
    .from("promo_codes")
    .insert({
      code,
      kind,
      discount_value: kind === "free_trial" ? 0 : discountValue,
      trial_days: kind === "free_trial" ? trialDays : 0,
      stream,
      max_uses: maxUses,
      expires_at: expiresAt,
      note,
      is_active: true,
      created_by: check.context.userId,
    })
    .select("*")
    .single();

  if (error) {
    if (error.code === "23505") {
      return NextResponse.json({ error: `Code "${code}" already exists.` }, { status: 409 });
    }
    if (error.code === "PGRST205" || error.code === "42P01") {
      return NextResponse.json(
        { error: "Database migration 202701020001 is pending. Run npx supabase db push --remote=lmvuprljsiqpgkdvknad." },
        { status: 503 },
      );
    }
    return NextResponse.json({ error: error.message || "Could not create promo code." }, { status: 503 });
  }

  return NextResponse.json({ promoCode: data }, { status: 201, headers: { "Cache-Control": "no-store" } });
}
