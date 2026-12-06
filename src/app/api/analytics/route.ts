import { NextRequest, NextResponse } from "next/server";
import { getAdminSession, enforcePasswordChangeStatus } from "@/lib/auth";
import { getUserAssignedBotIds } from "@/lib/permissions";
import {
  getSystemStatisticsReport,
  type PostSortBy,
  type StatsDateRange,
} from "@/lib/analytics-service";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const session = await getAdminSession(req);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const pwdCheck = enforcePasswordChangeStatus(session);
    if (pwdCheck) return pwdCheck;

    const { searchParams } = new URL(req.url);
    const assignedIds = await getUserAssignedBotIds(session);

    const requestedBotId = searchParams.get("botId");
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

    const rawRange = searchParams.get("dateRange") || "all";
    const dateRange: StatsDateRange =
      rawRange === "today" || rawRange === "7d" || rawRange === "30d" ? rawRange : "all";

    const rawSort = searchParams.get("sortBy") || "recent";
    const sortBy: PostSortBy =
      rawSort === "clicks" ||
      rawSort === "ctr" ||
      rawSort === "reactions" ||
      rawSort === "engagement"
        ? rawSort
        : "recent";

    const report = await getSystemStatisticsReport({
      botIds: allowedBotIds,
      channelId: searchParams.get("channelId") || "all",
      dateRange,
      search: searchParams.get("q") || "",
      statusFilter: searchParams.get("status") || "all",
      sortBy,
    });

    return NextResponse.json(report, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    console.error("[Analytics GET Error]", error);
    return NextResponse.json(
      { error: "Failed to load system statistics." },
      { status: 500 }
    );
  }
}
