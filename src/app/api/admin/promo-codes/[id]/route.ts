import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/require-admin";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const check = await requireAdmin();
  if (!check.ok) return check.response;
  const { id } = await params;
  if (!UUID_PATTERN.test(id)) return NextResponse.json({ error: "Invalid promo code ID." }, { status: 400 });

  let body: { isActive?: boolean; maxUses?: number | null };
  try {
    body = (await request.json()) as { isActive?: boolean; maxUses?: number | null };
  } catch {
    return NextResponse.json({ error: "Invalid body." }, { status: 400 });
  }

  const updates: { is_active?: boolean; max_uses?: number | null; updated_at: string } = {
    updated_at: new Date().toISOString(),
  };
  if (typeof body.isActive === "boolean") updates.is_active = body.isActive;
  if (body.maxUses === null) updates.max_uses = null;
  else if (typeof body.maxUses === "number" && Number.isInteger(body.maxUses) && body.maxUses >= 1) {
    updates.max_uses = body.maxUses;
  }

  const { data, error } = await check.context.admin
    .from("promo_codes")
    .update(updates)
    .eq("id", id)
    .select("*")
    .maybeSingle();

  if (error || !data) return NextResponse.json({ error: "Could not update promo code." }, { status: 503 });
  return NextResponse.json({ promoCode: data }, { headers: { "Cache-Control": "no-store" } });
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const check = await requireAdmin();
  if (!check.ok) return check.response;
  const { id } = await params;
  if (!UUID_PATTERN.test(id)) return NextResponse.json({ error: "Invalid promo code ID." }, { status: 400 });

  const { error } = await check.context.admin.from("promo_codes").delete().eq("id", id);
  if (error) return NextResponse.json({ error: "Could not delete promo code." }, { status: 503 });
  return NextResponse.json({ deleted: true });
}
