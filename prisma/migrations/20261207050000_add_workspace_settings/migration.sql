-- CreateTable
CREATE TABLE IF NOT EXISTS "workspace_settings" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "workspaceName" TEXT NOT NULL DEFAULT 'Botdesk Workspace',
    "publicAppUrl" TEXT,
    "defaultTimezone" TEXT NOT NULL DEFAULT 'Asia/Yangon',
    "defaultTrackClicks" BOOLEAN NOT NULL DEFAULT true,
    "activityRetentionDays" INTEGER NOT NULL DEFAULT 180,
    "updatedByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "workspace_settings_pkey" PRIMARY KEY ("id")
);
