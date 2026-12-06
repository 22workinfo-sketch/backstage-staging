import { prisma } from "./prisma";
import { recordAuditLog } from "./audit";

export interface WorkspaceSettingsDTO {
  id: string;
  workspaceName: string;
  publicAppUrl: string | null;
  defaultTimezone: string;
  defaultTrackClicks: boolean;
  activityRetentionDays: number;
  updatedByUserId: string | null;
  updatedAt: string;
}

export interface UpdateWorkspaceSettingsInput {
  workspaceName?: string;
  publicAppUrl?: string | null;
  defaultTimezone?: string;
  defaultTrackClicks?: boolean;
  activityRetentionDays?: number;
}

export interface WorkspaceDiagnosticsDTO {
  database: {
    status: "connected" | "error";
    latencyMs: number | null;
    error?: string;
  };
  counts: {
    botsTotal: number;
    botsActive: number;
    channelsTotal: number;
    postsTotal: number;
    staffActive: number;
  };
  environment: {
    storageProvider: string;
    encryptionConfigured: boolean;
    publicAppUrlEnv: string | null;
    nodeEnv: string;
  };
  recentAuditLogs: Array<{
    id: string;
    action: string;
    actorEmail: string | null;
    botName: string | null;
    createdAt: string;
  }>;
}

export const DEFAULT_WORKSPACE_SETTINGS: WorkspaceSettingsDTO = {
  id: "default",
  workspaceName: "Botdesk Workspace",
  publicAppUrl: null,
  defaultTimezone: "Asia/Yangon",
  defaultTrackClicks: true,
  activityRetentionDays: 180,
  updatedByUserId: null,
  updatedAt: new Date(0).toISOString(),
};

export function validatePublicAppUrl(raw: string | null | undefined): string | null {
  if (raw === undefined || raw === null) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("Public Tracking URL must be a valid URL (e.g. https://botdek.io).");
  }

  if (parsed.protocol !== "https:") {
    throw new Error("Public Tracking URL must use HTTPS (e.g. https://botdek.io).");
  }

  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "0.0.0.0" ||
    host === "::1" ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  ) {
    throw new Error("Public Tracking URL cannot point to localhost or an internal host.");
  }

  return parsed.origin;
}

export function validateTimezone(tz: string): string {
  const trimmed = (tz || "").trim();
  if (!trimmed) {
    throw new Error("Default timezone is required.");
  }
  try {
    Intl.DateTimeFormat(undefined, { timeZone: trimmed });
    return trimmed;
  } catch {
    throw new Error(`Invalid IANA timezone: "${trimmed}".`);
  }
}

export async function getWorkspaceSettings(): Promise<WorkspaceSettingsDTO> {
  try {
    const row = await prisma.workspaceSettings.findUnique({
      where: { id: "default" },
    });
    if (!row) {
      return {
        ...DEFAULT_WORKSPACE_SETTINGS,
        updatedAt: new Date().toISOString(),
      };
    }
    return {
      id: row.id,
      workspaceName: row.workspaceName,
      publicAppUrl: row.publicAppUrl,
      defaultTimezone: row.defaultTimezone,
      defaultTrackClicks: row.defaultTrackClicks,
      activityRetentionDays: row.activityRetentionDays,
      updatedByUserId: row.updatedByUserId,
      updatedAt: row.updatedAt.toISOString(),
    };
  } catch {
    // Graceful fallback if table migration hasn't run yet
    return {
      ...DEFAULT_WORKSPACE_SETTINGS,
      updatedAt: new Date().toISOString(),
    };
  }
}

export async function updateWorkspaceSettings(
  input: UpdateWorkspaceSettingsInput,
  adminUserId: string
): Promise<WorkspaceSettingsDTO> {
  const current = await getWorkspaceSettings();

  const workspaceName =
    input.workspaceName !== undefined
      ? input.workspaceName.trim()
      : current.workspaceName;
  if (!workspaceName || workspaceName.length > 64) {
    throw new Error("Workspace name must be between 1 and 64 characters.");
  }

  const publicAppUrl =
    input.publicAppUrl !== undefined
      ? validatePublicAppUrl(input.publicAppUrl)
      : current.publicAppUrl;

  const defaultTimezone =
    input.defaultTimezone !== undefined
      ? validateTimezone(input.defaultTimezone)
      : current.defaultTimezone;

  const defaultTrackClicks =
    input.defaultTrackClicks !== undefined
      ? Boolean(input.defaultTrackClicks)
      : current.defaultTrackClicks;

  const activityRetentionDays =
    input.activityRetentionDays !== undefined
      ? Number(input.activityRetentionDays)
      : current.activityRetentionDays;
  if (
    !Number.isInteger(activityRetentionDays) ||
    activityRetentionDays < 7 ||
    activityRetentionDays > 3650
  ) {
    throw new Error("Data retention days must be a whole number between 7 and 3650.");
  }

  const saved = await prisma.workspaceSettings.upsert({
    where: { id: "default" },
    create: {
      id: "default",
      workspaceName,
      publicAppUrl,
      defaultTimezone,
      defaultTrackClicks,
      activityRetentionDays,
      updatedByUserId: adminUserId,
    },
    update: {
      workspaceName,
      publicAppUrl,
      defaultTimezone,
      defaultTrackClicks,
      activityRetentionDays,
      updatedByUserId: adminUserId,
    },
  });

  await recordAuditLog({
    action: "WORKSPACE_SETTINGS_UPDATED",
    adminUserId,
    details: {
      workspaceName: saved.workspaceName,
      publicAppUrl: saved.publicAppUrl,
      defaultTimezone: saved.defaultTimezone,
      defaultTrackClicks: saved.defaultTrackClicks,
      activityRetentionDays: saved.activityRetentionDays,
    },
  });

  return {
    id: saved.id,
    workspaceName: saved.workspaceName,
    publicAppUrl: saved.publicAppUrl,
    defaultTimezone: saved.defaultTimezone,
    defaultTrackClicks: saved.defaultTrackClicks,
    activityRetentionDays: saved.activityRetentionDays,
    updatedByUserId: saved.updatedByUserId,
    updatedAt: saved.updatedAt.toISOString(),
  };
}

export async function getWorkspaceDiagnostics(): Promise<WorkspaceDiagnosticsDTO> {
  const start = Date.now();
  let dbStatus: "connected" | "error" = "connected";
  let latencyMs: number | null = null;
  let dbError: string | undefined;

  try {
    await prisma.$queryRaw`SELECT 1`;
    latencyMs = Date.now() - start;
  } catch (err) {
    dbStatus = "error";
    dbError = err instanceof Error ? err.message : "Database ping failed";
  }

  const [botsTotal, botsActive, channelsTotal, postsTotal, staffActive, auditRows] =
    await Promise.all([
      prisma.bot.count().catch(() => 0),
      prisma.bot.count({ where: { isActive: true } }).catch(() => 0),
      prisma.botChannel.count().catch(() => 0),
      prisma.channelPost.count().catch(() => 0),
      prisma.adminUser.count({ where: { isActive: true } }).catch(() => 0),
      prisma.auditLog
        .findMany({
          orderBy: { createdAt: "desc" },
          take: 10,
          include: {
            adminUser: { select: { email: true } },
            bot: { select: { name: true } },
          },
        })
        .catch(() => []),
    ]);

  const storageProvider =
    process.env.STORAGE_PROVIDER ||
    (process.env.NEON_S3_BUCKET || process.env.S3_BUCKET ? "neon-s3" : "local");

  const encryptionConfigured = Boolean(
    process.env.BOT_TOKEN_ENCRYPTION_KEY &&
      process.env.BOT_TOKEN_ENCRYPTION_KEY.trim().length >= 16
  );

  const publicAppUrlEnv =
    process.env.PUBLIC_APP_URL ||
    process.env.APP_URL ||
    process.env.NEXT_PUBLIC_APP_URL ||
    null;

  return {
    database: {
      status: dbStatus,
      latencyMs,
      ...(dbError ? { error: dbError } : {}),
    },
    counts: {
      botsTotal,
      botsActive,
      channelsTotal,
      postsTotal,
      staffActive,
    },
    environment: {
      storageProvider,
      encryptionConfigured,
      publicAppUrlEnv,
      nodeEnv: process.env.NODE_ENV || "development",
    },
    recentAuditLogs: auditRows.map((row: any) => ({
      id: row.id,
      action: row.action,
      actorEmail: row.adminUser?.email || null,
      botName: row.bot?.name || null,
      createdAt: row.createdAt.toISOString(),
    })),
  };
}
