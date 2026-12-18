-- AlterTable
ALTER TABLE "support_messages" ADD COLUMN IF NOT EXISTS "sentMessageIds" INTEGER[] DEFAULT ARRAY[]::INTEGER[];
