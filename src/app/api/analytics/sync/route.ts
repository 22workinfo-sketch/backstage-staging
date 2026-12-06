import { NextRequest, NextResponse } from "next/server";
import { getAdminSession, enforcePasswordChangeStatus } from "@/lib/auth";
import { getUserAssignedBotIds } from "@/lib/permissions";
import { syncChannelMemberCounts } from "@/lib/analytics-service";
import { verifyRequestOrigin } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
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

    const body = await req.json().catch(() => ({}));
    const assignedIds = await getUserAssignedBotIds(session);

    const requestedBotId = typeof body?.botId === "string" ? body.botId : "all";
    let allowedBotIds = assignedIds;
    if (requestedBotId && requestedBotId !== "all") {
      if (session.role !== "SUPER_ADMIN" && !assignedIds.includes(requestedBotId)) {
        return NextResponse.json(
          { error: "Forbidden: You are not assigned to this bot." },
          { status: 403 }
        );
      }
      allowedBotIds = [requestedBotId];
    }

    const channelId = typeof body?.channelId === "string" ? body.channelId : "all";
    const syncResult = await syncChannelMemberCounts(allowedBotIds, channelId);

    return NextResponse.json({
      success: true,
      ...syncResult,
    });
  } catch (error) {
    console.error("[Analytics Sync Error]", error);
    return NextResponse.json(
      { error: "Failed to sync live channel member counts." },
      { status: 500 }
    );
  }
}
