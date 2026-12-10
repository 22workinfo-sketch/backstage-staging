import { redirect } from "next/navigation";
import { getAdminSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getUserAssignedBotIds } from "@/lib/permissions";
import { getSystemStatisticsReport } from "@/lib/analytics-service";
import { getChannelActivityEvents } from "@/lib/activity-service";
import {
  SystemStatisticsDashboard,
  type StatsTabId,
} from "@/components/analytics/SystemStatisticsDashboard";

export const dynamic = "force-dynamic";

const VALID_STATS_TABS: StatsTabId[] = ["members", "posting", "engagement"];

export default async function StatisticsPage({
  searchParams,
}: {
  searchParams?: { tab?: string } | Promise<{ tab?: string }>;
}) {
  const session = await getAdminSession();
  if (!session) {
    redirect("/login");
  }

  if (session.mustChangePassword) {
    redirect("/login?changePassword=true");
  }

  const resolvedParams = searchParams ? await Promise.resolve(searchParams) : undefined;
  const requestedTab = resolvedParams?.tab as StatsTabId | undefined;
  const initialTab: StatsTabId =
    requestedTab && VALID_STATS_TABS.includes(requestedTab) ? requestedTab : "members";

  const assignedIds = await getUserAssignedBotIds(session);

  const [botsData, channelsData, initialReport, initialActivity] = await Promise.all([
    prisma.bot.findMany({
      where: {
        id: { in: assignedIds },
        isActive: true,
        NOT: { username: { startsWith: "facebook:" } },
      },
      select: { id: true, name: true, username: true },
      orderBy: { name: "asc" },
    }),
    prisma.botChannel.findMany({
      where: { botId: { in: assignedIds } },
      select: { id: true, botId: true, name: true, telegramChatId: true },
      orderBy: { name: "asc" },
    }),
    getSystemStatisticsReport({
      botIds: assignedIds,
      channelId: "all",
      dateRange: "all",
      sortBy: "recent",
    }),
    getChannelActivityEvents({
      botIds: assignedIds,
      page: 1,
      limit: 15,
    }),
  ]);

  return (
    <SystemStatisticsDashboard
      bots={botsData}
      channels={channelsData}
      initialReport={initialReport}
      initialActivityEvents={initialActivity.events}
      initialActivityTotal={initialActivity.total}
      initialActivityTotalPages={initialActivity.totalPages}
      initialTab={initialTab}
      userRole={session.role}
    />
  );
}
