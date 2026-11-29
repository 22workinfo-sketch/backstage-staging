-- Idempotent migration for reply quote and emoji reaction columns on support_messages
ALTER TABLE "support_messages" ADD COLUMN IF NOT EXISTS "replyToId" BIGINT;
ALTER TABLE "support_messages" ADD COLUMN IF NOT EXISTS "replyToText" TEXT;
ALTER TABLE "support_messages" ADD COLUMN IF NOT EXISTS "replyToSender" TEXT;
ALTER TABLE "support_messages" ADD COLUMN IF NOT EXISTS "reactions" TEXT;
