-- Idempotent migration for channel post analytics, member snapshots, reactions, and click tracking
ALTER TABLE "bot_channels" ADD COLUMN IF NOT EXISTS "memberCount" INTEGER;
ALTER TABLE "bot_channels" ADD COLUMN IF NOT EXISTS "memberCountUpdatedAt" TIMESTAMP(3);

ALTER TABLE "channel_posts" ADD COLUMN IF NOT EXISTS "trackClicks" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "channel_posts" ADD COLUMN IF NOT EXISTS "trackingBaseUrl" TEXT;
ALTER TABLE "channel_posts" ADD COLUMN IF NOT EXISTS "memberCountAtPublish" INTEGER;
ALTER TABLE "channel_posts" ADD COLUMN IF NOT EXISTS "reactionCounts" JSONB;
ALTER TABLE "channel_posts" ADD COLUMN IF NOT EXISTS "reactionsTotal" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "channel_posts" ADD COLUMN IF NOT EXISTS "reactionsUpdatedAt" TIMESTAMP(3);
ALTER TABLE "channel_posts" ADD COLUMN IF NOT EXISTS "viewsCount" INTEGER;

CREATE TABLE IF NOT EXISTS "channel_member_snapshots" (
    "id" TEXT NOT NULL,
    "botId" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "memberCount" INTEGER NOT NULL,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "channel_member_snapshots_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "channel_post_links" (
    "id" TEXT NOT NULL,
    "shortCode" TEXT NOT NULL,
    "postId" TEXT NOT NULL,
    "botId" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "buttonIndex" INTEGER NOT NULL,
    "buttonLabel" TEXT NOT NULL,
    "targetUrl" TEXT NOT NULL,
    "clicksCount" INTEGER NOT NULL DEFAULT 0,
    "uniqueClicksCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "channel_post_links_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "channel_post_clicks" (
    "id" TEXT NOT NULL,
    "linkId" TEXT NOT NULL,
    "postId" TEXT NOT NULL,
    "botId" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "visitorHash" TEXT NOT NULL,
    "isUnique" BOOLEAN NOT NULL DEFAULT false,
    "clickedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "channel_post_clicks_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "channel_post_links_shortCode_key" ON "channel_post_links"("shortCode");
CREATE INDEX IF NOT EXISTS "channel_member_snapshots_channelId_recordedAt_idx" ON "channel_member_snapshots"("channelId", "recordedAt");
CREATE INDEX IF NOT EXISTS "channel_member_snapshots_botId_recordedAt_idx" ON "channel_member_snapshots"("botId", "recordedAt");
CREATE INDEX IF NOT EXISTS "channel_post_links_postId_idx" ON "channel_post_links"("postId");
CREATE INDEX IF NOT EXISTS "channel_post_links_channelId_idx" ON "channel_post_links"("channelId");
CREATE INDEX IF NOT EXISTS "channel_post_clicks_postId_clickedAt_idx" ON "channel_post_clicks"("postId", "clickedAt");
CREATE INDEX IF NOT EXISTS "channel_post_clicks_linkId_visitorHash_idx" ON "channel_post_clicks"("linkId", "visitorHash");
CREATE INDEX IF NOT EXISTS "channel_post_clicks_botId_clickedAt_idx" ON "channel_post_clicks"("botId", "clickedAt");

DO $$ BEGIN
  ALTER TABLE "channel_member_snapshots" ADD CONSTRAINT "channel_member_snapshots_botId_fkey" FOREIGN KEY ("botId") REFERENCES "bots"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "channel_member_snapshots" ADD CONSTRAINT "channel_member_snapshots_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "bot_channels"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "channel_post_links" ADD CONSTRAINT "channel_post_links_postId_fkey" FOREIGN KEY ("postId") REFERENCES "channel_posts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "channel_post_links" ADD CONSTRAINT "channel_post_links_botId_fkey" FOREIGN KEY ("botId") REFERENCES "bots"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "channel_post_links" ADD CONSTRAINT "channel_post_links_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "bot_channels"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "channel_post_clicks" ADD CONSTRAINT "channel_post_clicks_linkId_fkey" FOREIGN KEY ("linkId") REFERENCES "channel_post_links"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "channel_post_clicks" ADD CONSTRAINT "channel_post_clicks_postId_fkey" FOREIGN KEY ("postId") REFERENCES "channel_posts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
