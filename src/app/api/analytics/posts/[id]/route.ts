import { NextRequest, NextResponse } from "next/server";
import { getAdminSession, enforcePasswordChangeStatus } from "@/lib/auth";
import { canUserMutate, getUserAssignedBotIds } from "@/lib/permissions";
import { updatePostViewsCount } from "@/lib/analytics-service";
import { prisma } from "@/lib/prisma";
import { verifyRequestOrigin } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

export async function PATCH(
  req: NextRequest,
  { params }: { params: { id: string } | Promise<{ id: string }> }
) {
  try {
    const originCheck = verifyRequestOrigin(req);
    if (!originCheck.isValid) {
      return NextResponse.json(
        { error: originCheck.error || "Forbidden" },
        { status: 403 }
      );
    }

    const session = await getAdminSession(req);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const pwdCheck = enforcePasswordChangeStatus(session);
    if (pwdCheck) return pwdCheck;

    const { id } = await Promise.resolve(params);
    const post = await prisma.channelPost.findUnique({
      where: { id },
      select: { id: true, botId: true },
    });

    if (!post) {
      return NextResponse.json({ error: "Post not found." }, { status: 404 });
    }

    const assignedIds = await getUserAssignedBotIds(session);
    if (session.role !== "SUPER_ADMIN" && !assignedIds.includes(post.botId)) {
      return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    }

    const allowed = await canUserMutate(session, post.botId);
    if (!allowed) {
      return NextResponse.json(
        { error: "Forbidden: Viewers cannot update post metrics." },
        { status: 403 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const rawViews = body?.viewsCount;
    const viewsCount =
      rawViews === null || rawViews === "" || rawViews === undefined
        ? null
        : Number(rawViews);

    const updated = await updatePostViewsCount(id, assignedIds, viewsCount);
    return NextResponse.json({ success: true, post: updated });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to update post views.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
