import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/require-user";
import { generateGroupCode, getGroupDiscountPercent } from "@/lib/growth";
import { getLivePlanByCode } from "@/lib/plans-server";

export async function GET(request: Request) {
  const check = await requireUser();
  if (!check.ok) return check.response;

  const url = new URL(request.url);
  const code = (url.searchParams.get("code") ?? "").trim().toUpperCase();
  const { admin, userId } = check.context;

  if (code) {
    const bundleRes = await admin.from("group_bundles").select("*").eq("code", code).maybeSingle();
    if (bundleRes.error || !bundleRes.data) {
      return NextResponse.json({ error: "Group bundle code not found." }, { status: 404 });
    }
    const bundle = bundleRes.data;
    const membersRes = await admin
      .from("group_bundle_members")
      .select("user_id, joined_at")
      .eq("bundle_id", bundle.id);
    const members = membersRes.data ?? [];
    const plan = await getLivePlanByCode(admin, bundle.plan_code);
    const baseEtb = plan?.amountEtb ?? 0;
    const discountEtb = Math.round((baseEtb * bundle.discount_percent) / 100);
    return NextResponse.json({
      bundle: {
        ...bundle,
        membersCount: members.length,
        isMember: members.some((m) => m.user_id === userId),
        baseEtb,
        discountEtb,
        finalEtb: Math.max(1, baseEtb - discountEtb),
      },
    });
  }

  // Return bundles created or joined by current user
  const myMembershipRes = await admin
    .from("group_bundle_members")
    .select("bundle_id")
    .eq("user_id", userId);
  const joinedIds = (myMembershipRes.data ?? []).map((m) => m.bundle_id);
  const orFilter = joinedIds.length
    ? `creator_user_id.eq.${userId},id.in.(${joinedIds.join(",")})`
    : `creator_user_id.eq.${userId}`;

  const bundlesRes = await admin
    .from("group_bundles")
    .select("*")
    .or(orFilter)
    .order("created_at", { ascending: false })
    .limit(10);

  if (bundlesRes.error) {
    return NextResponse.json({ bundles: [] });
  }

  const bundles = bundlesRes.data ?? [];
  const memberCounts = new Map<string, number>();
  if (bundles.length > 0) {
    const allMembers = await admin
      .from("group_bundle_members")
      .select("bundle_id")
      .in("bundle_id", bundles.map((b) => b.id));
    for (const m of allMembers.data ?? []) {
      memberCounts.set(m.bundle_id, (memberCounts.get(m.bundle_id) ?? 0) + 1);
    }
  }

  return NextResponse.json({
    bundles: bundles.map((b) => ({
      ...b,
      membersCount: memberCounts.get(b.id) ?? 1,
    })),
  });
}

export async function POST(request: Request) {
  const check = await requireUser();
  if (!check.ok) return check.response;

  let body: { action?: "create" | "join"; stream?: string; planCode?: string; targetSize?: number; code?: string };
  try {
    body = (await request.json()) as {
      action?: "create" | "join";
      stream?: string;
      planCode?: string;
      targetSize?: number;
      code?: string;
    };
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const { admin, userId } = check.context;

  if (body.action === "join") {
    const code = (body.code ?? "").trim().toUpperCase();
    if (!code) return NextResponse.json({ error: "Enter a group bundle code." }, { status: 400 });
    const bundleRes = await admin.from("group_bundles").select("*").eq("code", code).maybeSingle();
    if (bundleRes.error || !bundleRes.data) {
      return NextResponse.json({ error: "Group bundle not found." }, { status: 404 });
    }
    const bundle = bundleRes.data;
    if (Date.parse(bundle.expires_at) < Date.now()) {
      return NextResponse.json({ error: "This group bundle has expired." }, { status: 400 });
    }
    const existingMembers = await admin
      .from("group_bundle_members")
      .select("user_id")
      .eq("bundle_id", bundle.id);
    const members = existingMembers.data ?? [];
    if (!members.some((m) => m.user_id === userId)) {
      if (members.length >= bundle.target_size) {
        return NextResponse.json({ error: "This group bundle is already full." }, { status: 400 });
      }
      await admin.from("group_bundle_members").insert({ bundle_id: bundle.id, user_id: userId });
      if (members.length + 1 >= bundle.target_size) {
        await admin.from("group_bundles").update({ status: "full" }).eq("id", bundle.id);
      }
    }
    return NextResponse.json({ bundle: { ...bundle, membersCount: Math.min(bundle.target_size, members.length + (members.some((m) => m.user_id === userId) ? 0 : 1)) } });
  }

  // Create new group bundle (3–5 friends)
  const stream = body.stream === "social-science" ? "social-science" : "natural-science";
  const plan = await getLivePlanByCode(admin, body.planCode ?? "monthly");
  if (!plan) return NextResponse.json({ error: "Choose Monthly, Quarterly, or Yearly." }, { status: 400 });

  const targetSize = Math.min(5, Math.max(3, Number.parseInt(String(body.targetSize ?? 3), 10) || 3));
  const discountPercent = getGroupDiscountPercent(targetSize);
  const code = generateGroupCode();

  const created = await admin
    .from("group_bundles")
    .insert({
      code,
      creator_user_id: userId,
      stream,
      plan_code: plan.code,
      target_size: targetSize,
      discount_percent: discountPercent,
    })
    .select("*")
    .single();

  if (created.error || !created.data) {
    return NextResponse.json({ error: "Could not create group bundle. Run the latest migration." }, { status: 503 });
  }

  await admin.from("group_bundle_members").insert({ bundle_id: created.data.id, user_id: userId });
  const baseEtb = plan.amountEtb;
  const discountEtb = Math.round((baseEtb * discountPercent) / 100);

  return NextResponse.json(
    {
      bundle: {
        ...created.data,
        membersCount: 1,
        baseEtb,
        discountEtb,
        finalEtb: Math.max(1, baseEtb - discountEtb),
      },
    },
    { status: 201 },
  );
}
