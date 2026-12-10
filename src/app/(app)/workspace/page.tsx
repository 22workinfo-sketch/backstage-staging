import { redirect } from "next/navigation";
import { getAdminSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getUserAssignedBotIds } from "@/lib/permissions";
import {
  getWorkspaceSettings,
  getWorkspaceDiagnostics,
} from "@/lib/workspace-service";
import WorkspaceSettingsClient, {
  type SettingsTab,
} from "@/components/workspace/WorkspaceSettingsClient";

export const dynamic = "force-dynamic";

const VALID_TABS: SettingsTab[] = ["general", "account", "bots", "health", "guide"];

export default async function WorkspacePage({
  searchParams,
}: {
  searchParams?: { tab?: string } | Promise<{ tab?: string }>;
}) {
  const resolvedParams = searchParams ? await Promise.resolve(searchParams) : undefined;
  const requestedTab = resolvedParams?.tab as SettingsTab | undefined;
  const initialTab: SettingsTab =
    requestedTab && VALID_TABS.includes(requestedTab) ? requestedTab : "general";
  const session = await getAdminSession();
  if (!session) {
    redirect("/login");
  }

  if (session.mustChangePassword) {
    redirect("/login?changePassword=true");
  }

  const assignedBotIds = await getUserAssignedBotIds(session);

  const [settings, diagnostics, bots, adminUser] = await Promise.all([
    getWorkspaceSettings(),
    getWorkspaceDiagnostics(),
    assignedBotIds.length > 0
      ? prisma.bot.findMany({
          where: { id: { in: assignedBotIds } },
          orderBy: { createdAt: "asc" },
          select: {
            id: true,
            name: true,
            username: true,
            isActive: true,
            connectionStatus: true,
            supportInboxEnabled: true,
            _count: {
              select: {
                channels: true,
                posts: true,
              },
            },
          },
        })
      : Promise.resolve([]),
    prisma.adminUser.findUnique({
      where: { id: session.id },
      select: {
        telegramUserId: true,
        telegramUsername: true,
        telegramLinkCode: true,
        telegramLinkExpiresAt: true,
      },
    }),
  ]);

  const isCodeValid =
    adminUser?.telegramLinkCode &&
    adminUser?.telegramLinkExpiresAt &&
    adminUser.telegramLinkExpiresAt > new Date();

  return (
    <WorkspaceSettingsClient
      currentUser={{
        id: session.id,
        email: session.email,
        role: session.role,
      }}
      canEditWorkspace={
        session.role === "SUPER_ADMIN" || session.role === "ADMIN"
      }
      initialSettings={settings}
      initialDiagnostics={diagnostics}
      initialTab={initialTab}
      initialBots={bots.map((b) => ({
        id: b.id,
        name: b.name,
        username: b.username,
        isActive: b.isActive,
        connectionStatus: b.connectionStatus,
        supportInboxEnabled: b.supportInboxEnabled,
        channelsCount: b._count.channels,
        postsCount: b._count.posts,
      }))}
      initialTelegramLink={{
        linked: Boolean(adminUser?.telegramUserId),
        telegramUserId: adminUser?.telegramUserId
          ? adminUser.telegramUserId.toString()
          : null,
        telegramUsername: adminUser?.telegramUsername || null,
        activeCode: isCodeValid ? adminUser?.telegramLinkCode || null : null,
        expiresAt:
          isCodeValid && adminUser?.telegramLinkExpiresAt
            ? adminUser.telegramLinkExpiresAt.toISOString()
            : null,
      }}
    />
  );
}
