import { redirect } from "next/navigation";
import { getAdminSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getUserAssignedBotIds } from "@/lib/permissions";
import { getSystemStatisticsReport } from "@/lib/analytics-service";
import { SystemStatisticsDashboard } from "@/components/analytics/SystemStatisticsDashboard";

export const dynamic = "force-dynamic";

export default async function StatisticsPage() {
  const session = await getAdminSession();
  if (!session) {
    redirect("/login");
  }

  if (session.mustChangePassword) {
    redirect("/login?changePassword=true");
  }

  const assignedIds = await getUserAssignedBotIds(session);

  const [botsData, channelsData, initialReport] = await Promise.all([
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
  ]);

  return (
    <SystemStatisticsDashboard
      bots={botsData}
      channels={channelsData}
      initialReport={initialReport}
      userRole={session.role}
    />
  );
}
