import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import type { ReactionTypeEmoji } from "grammy/types";
import type { AdminSession } from "../auth";
import { prisma } from "../prisma";
import { InboxError, requireInboxBot } from "./access";
import { MAX_REPLY_LENGTH, splitReply } from "./text";
import { resolveBotToken } from "../bot-service";
import { createTelegramApi } from "../telegram-client";
import { getStorageProvider } from "../storage";

export const PAGE_SIZE = 40;
const owner = { select: { id: true, email: true } };
const messageFields = {
  id: true, body: true, status: true, sentParts: true, lastError: true, attachmentName: true,
  createdAt: true, sender: { select: { email: true } },
  replyToId: true, replyToText: true, replyToSender: true,
  reactions: true,
} satisfies Prisma.SupportMessageSelect;

export function formatWeakEtag(scope: "list" | "thread", signature: string): string {
  // HTTP headers require ByteString (ISO-8859-1); hashing keeps Unicode customer names and search queries ASCII-safe.
  const digest = createHash("sha256").update(signature).digest("base64url").slice(0, 24);
  return `W/"${scope}:${digest}"`;
}

export function matchesEtag(ifNoneMatch: string | null, etag: string | null): boolean {
  if (!ifNoneMatch || !etag) return false;
  const bare = etag.replace(/^W\//, "");
  return ifNoneMatch
    .split(",")
    .some((candidate) => {
      const trimmed = candidate.trim();
      return trimmed === etag || trimmed === bare;
    });
}

export async function getThreadsEtag(user: AdminSession, botId: string, query: URLSearchParams): Promise<string | null> {
  await requireInboxBot(user, botId);
  const filter = query.get("filter") || "all";
  const search = query.get("q")?.trim().slice(0, 120) || "";
  const page = Number(query.get("page") || "0");
  if (!Number.isSafeInteger(page) || page < 0 || page > 100000) throw new InboxError(400, "Invalid page.");
  try {
    const [row] = await prisma.$queryRaw<{ sig: string }[]>`
      SELECT (
        COALESCE((
          SELECT COUNT(*)::text || ':' || COALESCE(MAX("lastActivityAt")::text, '') || ':' ||
            COALESCE(BIT_XOR(hashtext(id || ':' || COALESCE("ownerId", '') || ':' || name || ':' || COALESCE(username, '') || ':' || resolved::text))::text, '0')
          FROM support_conversations WHERE "botId" = ${botId}
        ), '0::0')
        || '|' ||
        COALESCE((
          SELECT COUNT(*)::text || ':' || COALESCE(MAX(m.id)::text, '0') || ':' ||
            COALESCE(BIT_XOR(hashtext(m.id::text || ':' || m.status || ':' || COALESCE(m.reactions, '') || ':' || LENGTH(m.body)::text))::text, '0')
          FROM support_messages m
          INNER JOIN support_conversations sc ON sc.id = m."conversationId"
          WHERE sc."botId" = ${botId}
        ), '0:0:0')
      ) AS sig
    `;
    if (!row?.sig) return null;
    return formatWeakEtag("list", `${filter}:${page}:${search}:${row.sig}`);
  } catch {
    return null;
  }
}

export async function getThreadEtag(user: AdminSession, botId: string, threadId: string, before: string | null): Promise<string | null> {
  await requireInboxBot(user, botId);
  if (before && !/^[1-9]\d{0,17}$/.test(before)) throw new InboxError(400, "Invalid message cursor.");
  try {
    const [row] = await prisma.$queryRaw<{ sig: string | null }[]>`
      SELECT (
        c.id || ':' || COALESCE(c."ownerId", '') || ':' || c.name || ':' || COALESCE(c.username, '') || ':' || c.resolved::text || '|' ||
        COALESCE((
          SELECT COUNT(*)::text || ':' || COALESCE(MAX(m.id)::text, '0') || ':' ||
            COALESCE(BIT_XOR(hashtext(m.id::text || ':' || m.status || ':' || COALESCE(m.reactions, '') || ':' || md5(m.body)))::text, '0')
          FROM support_messages m
          WHERE m."conversationId" = c.id
        ), '0:0:0')
      ) AS sig
      FROM support_conversations c
      WHERE c.id = ${threadId} AND c."botId" = ${botId}
      LIMIT 1
    `;
    if (!row?.sig) return null;
    return formatWeakEtag("thread", `${before || "latest"}:${row.sig}`);
  } catch {
    return null;
  }
}

function buildThreadsWhere(
  user: AdminSession,
  botId: string,
  filter: string | null,
  search?: string
): Prisma.SupportConversationWhereInput {
  return {
    botId,
    ...(filter === "everything" ? {} : { resolved: filter === "resolved" }),
    ...(filter === "mine" ? { ownerId: user.id } : {}),
    ...(search
      ? {
          OR: [
            { name: { contains: search, mode: "insensitive" } },
            { username: { contains: search.replace(/^@/, ""), mode: "insensitive" } },
            { chatId: { contains: search } },
          ],
        }
      : {}),
  };
}

export async function listThreads(user: AdminSession, botId: string, query: URLSearchParams) {
  await requireInboxBot(user, botId);
  const filter = query.get("filter");
  const search = query.get("q")?.trim().slice(0, 120);
  const page = Number(query.get("page") || "0");
  if (!Number.isSafeInteger(page) || page < 0 || page > 100000) throw new InboxError(400, "Invalid page.");
  const rows = await prisma.supportConversation.findMany({
    where: buildThreadsWhere(user, botId, filter, search),
    orderBy: [{ lastActivityAt: "desc" }, { id: "asc" }], skip: page * PAGE_SIZE, take: PAGE_SIZE + 1,
    select: { id: true, chatId: true, name: true, username: true, lastActivityAt: true, owner,
      messages: { orderBy: { id: "desc" }, take: 1, select: { id: true, body: true, attachmentName: true, status: true } } },
  });
  return { items: rows.slice(0, PAGE_SIZE).map(({ messages, ...item }) => ({
    ...item,
    preview: (messages[0]?.body || messages[0]?.attachmentName || "").slice(0, 140),
    lastMessageId: messages[0]?.id ? messages[0].id.toString() : null,
    lastMessageStatus: messages[0]?.status || null,
  })), hasMore: rows.length > PAGE_SIZE };
}

export async function exportInboxThreadsForExcel(
  user: AdminSession,
  botId: string,
  query: URLSearchParams
) {
  await requireInboxBot(user, botId);
  const bot = await prisma.bot.findUnique({
    where: { id: botId },
    select: { name: true, username: true },
  });
  const filter = query.get("filter");
  const search = query.get("q")?.trim().slice(0, 120);
  const rows = await prisma.supportConversation.findMany({
    where: buildThreadsWhere(user, botId, filter, search),
    orderBy: [{ lastActivityAt: "desc" }, { id: "asc" }],
    take: 5000,
    select: {
      id: true,
      chatId: true,
      name: true,
      username: true,
      resolved: true,
      lastActivityAt: true,
      owner,
      messages: {
        orderBy: { id: "desc" },
        take: 1,
        select: { body: true, attachmentName: true },
      },
    },
  });

  return {
    botName: bot?.name || "support-inbox",
    botUsername: bot?.username || "",
    rows: rows.map(({ messages, ...item }) => ({
      name: item.name,
      username: item.username ? `@${item.username}` : "",
      chatId: item.chatId,
      status: item.resolved ? "Resolved" : "Open",
      ownerEmail: item.owner?.email || "",
      preview: (messages[0]?.body || messages[0]?.attachmentName || "").slice(0, 200),
      lastActivityAt: item.lastActivityAt.toISOString(),
    })),
  };
}

export async function readThread(user: AdminSession, botId: string, threadId: string, before: string | null) {
  await requireInboxBot(user, botId);
  if (before && !/^[1-9]\d{0,17}$/.test(before)) throw new InboxError(400, "Invalid message cursor.");
  const thread = await prisma.supportConversation.findFirst({
    where: { id: threadId, botId },
    select: { id: true, chatId: true, name: true, username: true, bot: { select: { username: true } }, owner, resolved: true,
      messages: { where: before ? { id: { lt: BigInt(before) } } : {}, orderBy: { id: "desc" },
        take: PAGE_SIZE + 1, select: messageFields } },
  });
  if (!thread) throw new InboxError(404, "Conversation unavailable.");
  const { messages, bot: threadBot, ...info } = thread;
  const platform = threadBot.username.startsWith("facebook:") ? "messenger" : "telegram";
  return { ...info, platform, hasOlder: messages.length > PAGE_SIZE,
    messages: messages.slice(0, PAGE_SIZE).reverse().map(m => {
      let parsedReactions: Array<{ emoji: string; count: number; byStaff?: boolean; byCustomer?: boolean }> = [];
      if (m.reactions) {
        try { parsedReactions = JSON.parse(m.reactions); } catch {}
      }
      return {
        ...m,
        id: m.id.toString(),
        replyToId: m.replyToId ? m.replyToId.toString() : null,
        reactions: parsedReactions,
      };
    }) };
}

// Serialize staff actions with incoming replies, so two agents cannot both claim an open chat.
async function lockThread(tx: Prisma.TransactionClient, botId: string, threadId: string) {
  const [thread] = await tx.$queryRaw<{ ownerId: string | null; resolved: boolean }[]>`
    SELECT "ownerId", resolved FROM support_conversations
    WHERE id = ${threadId} AND "botId" = ${botId} FOR UPDATE`;
  if (!thread) throw new InboxError(404, "Conversation unavailable.");
  return thread;
}

export async function queueReply(
  user: AdminSession,
  botId: string,
  threadId: string,
  body: unknown,
  key: unknown,
  attachment?: { attachmentId: string; attachmentName: string },
  replyTo?: { id?: string; text?: string; sender?: string }
) {
  await requireInboxBot(user, botId);
  const text = typeof body === "string" ? body : "";
  if (!text.trim() && !attachment)
    throw new InboxError(400, "Enter a reply of up to 65,536 characters.");
  if (text.length > MAX_REPLY_LENGTH || text.includes("\0"))
    throw new InboxError(400, "Enter a reply of up to 65,536 characters.");
  if (typeof key !== "string" || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(key))
    throw new InboxError(400, "Invalid reply identifier.");
  const parts = splitReply(text);

  let replyToId: bigint | null = null;
  let replyToText: string | null = null;
  let replyToSender: string | null = null;
  if (replyTo?.id && /^\d+$/.test(replyTo.id)) {
    replyToId = BigInt(replyTo.id);
    replyToText = typeof replyTo.text === "string" ? replyTo.text.slice(0, 300) : null;
    replyToSender = typeof replyTo.sender === "string" ? replyTo.sender.slice(0, 100) : null;
  }

  return prisma.$transaction(async tx => {
    const thread = await lockThread(tx, botId, threadId);
    const old = await tx.supportMessage.findUnique({ where: { conversationId_clientKey: { conversationId: threadId, clientKey: key } } });
    if (old) {
      if (old.senderId !== user.id || old.body !== text) throw new InboxError(409, "Reply identifier already used.");
      return { id: old.id.toString() };
    }
    if (thread.resolved || (thread.ownerId && thread.ownerId !== user.id))
      throw new InboxError(409, "Reopen or take ownership of this conversation before replying.");
    await tx.supportConversation.update({ where: { id: threadId }, data: { ownerId: user.id, lastActivityAt: new Date() } });
    const message = await tx.supportMessage.create({
      data: {
        conversationId: threadId,
        senderId: user.id,
        clientKey: key,
        body: text,
        parts,
        attachmentId: attachment?.attachmentId ?? null,
        attachmentName: attachment?.attachmentName ?? null,
        status: "QUEUED",
        availableAt: new Date(Date.now() - 2000),
        replyToId,
        replyToText,
        replyToSender,
      },
      select: { id: true },
    });
    return { id: message.id.toString() };
  });
}

export async function syncThreadProfile(user: AdminSession, botId: string, threadId: string) {
  await requireInboxBot(user, botId);
  const thread = await prisma.supportConversation.findFirst({
    where: { id: threadId, botId },
    select: {
      id: true,
      chatId: true,
      bot: { select: { username: true, encryptedToken: true, tokenEnvVar: true } },
    },
  });
  if (!thread) throw new InboxError(404, "Conversation unavailable.");
  if (thread.bot.username.startsWith("facebook:") || thread.bot.tokenEnvVar === "MESSENGER_PAGE_ACCESS_TOKEN") {
    throw new InboxError(400, "Telegram profile refresh is only supported for Telegram conversations.");
  }
  const token = resolveBotToken(thread.bot);
  if (!token) throw new InboxError(503, "Bot credentials are unavailable.");

  const api = createTelegramApi(token, { timeoutSeconds: 10 });
  let chat: Awaited<ReturnType<typeof api.getChat>>;
  try {
    chat = await api.getChat(thread.chatId);
  } catch {
    throw new InboxError(502, "Could not fetch customer profile from Telegram.");
  }
  const username =
    "username" in chat && typeof chat.username === "string" && chat.username.trim()
      ? chat.username.trim()
      : null;

  await prisma.supportConversation.update({
    where: { id: thread.id },
    data: { username },
  });
  return { username };
}

export async function deleteInboxMessage(
  user: AdminSession,
  botId: string,
  threadId: string,
  messageId: unknown
) {
  await requireInboxBot(user, botId);
  if (typeof messageId !== "string" || !/^\d{1,18}$/.test(messageId)) {
    throw new InboxError(400, "Invalid message ID.");
  }

  const supervisor = user.role === "ADMIN" || user.role === "SUPER_ADMIN";
  const targetId = BigInt(messageId);

  const msg = await prisma.$transaction(async tx => {
    const thread = await lockThread(tx, botId, threadId);
    if (thread.ownerId && thread.ownerId !== user.id && !supervisor) {
      throw new InboxError(409, "Take over this conversation before deleting its messages.");
    }
    const found = await tx.supportMessage.findFirst({
      where: { id: targetId, conversationId: threadId },
      include: { conversation: { select: { chatId: true, bot: true } } },
    });
    if (!found) throw new InboxError(404, "Message not found.");
    if (found.status === "RECEIVED") {
      throw new InboxError(400, "Only staff replies can be deleted.");
    }
    if (found.status === "SENDING") {
      throw new InboxError(409, "Wait until the message finishes sending before deleting.");
    }
    return found;
  });

  // 1. Collect all Telegram message IDs delivered for this reply (single or multi-part)
  const tgMessageIds = Array.from(
    new Set(
      [
        ...(Array.isArray(msg.sentMessageIds) ? msg.sentMessageIds : []),
        ...(msg.lastSentMessageId ? [msg.lastSentMessageId] : []),
      ].filter((id): id is number => typeof id === "number" && id > 0)
    )
  );

  let deletedFromTelegram = true;
  if (tgMessageIds.length > 0) {
    const bot = msg.conversation.bot;
    const isMessenger =
      bot.username.startsWith("facebook:") ||
      bot.tokenEnvVar === "MESSENGER_PAGE_ACCESS_TOKEN";
    if (!isMessenger) {
      const token = resolveBotToken(bot);
      if (!token) throw new InboxError(503, "Bot credentials are unavailable.");
      const api = createTelegramApi(token, { timeoutSeconds: 15 });
      for (const tgId of tgMessageIds) {
        try {
          await api.deleteMessage(msg.conversation.chatId, tgId);
        } catch (err: any) {
          const desc = String(err?.description || err?.message || "");
          // If already deleted on Telegram side, proceed cleanly
          if (/message to delete not found|MESSAGE_ID_INVALID/i.test(desc)) {
            continue;
          }
          // Telegram restricts bots from deleting messages older than 48 hours in private chats
          if (/message can't be deleted/i.test(desc)) {
            throw new InboxError(
              400,
              "Telegram does not allow deleting messages sent more than 48 hours ago."
            );
          }
          deletedFromTelegram = false;
          throw new InboxError(
            502,
            `Could not delete message on Telegram: ${desc || "Telegram API error"}`
          );
        }
      }
    }
  }

  // 2. Remove stored attachment if no other message references it
  if (msg.attachmentId && (msg.attachmentId.startsWith("inbox/") || msg.attachmentId.includes("/"))) {
    const otherRef = await prisma.supportMessage.findFirst({
      where: { id: { not: targetId }, attachmentId: msg.attachmentId },
      select: { id: true },
    });
    if (!otherRef) {
      try {
        await getStorageProvider().deleteObject(msg.attachmentId);
      } catch {
        // Ignore storage cleanup error
      }
    }
  }

  // 3. Delete the SupportMessage row from database
  await prisma.supportMessage.deleteMany({
    where: { id: targetId, conversationId: threadId },
  });

  return { deleted: true, deletedFromTelegram, telegramDeletedCount: tgMessageIds.length };
}

export async function changeThread(user: AdminSession, botId: string, threadId: string, action: unknown, messageId?: unknown, newName?: unknown, emoji?: unknown) {
  await requireInboxBot(user, botId);
  return prisma.$transaction(async tx => {
    const thread = await lockThread(tx, botId, threadId);
    const supervisor = user.role === "ADMIN" || user.role === "SUPER_ADMIN";

    if (action === "react") {
      if (typeof messageId !== "string" || !/^\d{1,18}$/.test(messageId)) {
        throw new InboxError(400, "Invalid message ID.");
      }
      if (typeof emoji !== "string" || !emoji.trim()) {
        throw new InboxError(400, "Invalid emoji.");
      }
      const targetEmoji = emoji.trim();
      const msg = await tx.supportMessage.findFirst({
        where: { id: BigInt(messageId), conversationId: threadId },
        include: { conversation: { select: { chatId: true, bot: true } } },
      });
      if (!msg) throw new InboxError(404, "Message not found.");

      let currentReactions: Array<{ emoji: string; count: number; byStaff?: boolean; byCustomer?: boolean }> = [];
      if (msg.reactions) {
        try { currentReactions = JSON.parse(msg.reactions); } catch {}
      }

      const existingIndex = currentReactions.findIndex(r => r.emoji === targetEmoji);
      let newByStaff = false;

      if (existingIndex >= 0) {
        const item = currentReactions[existingIndex];
        if (item.byStaff) {
          item.byStaff = false;
          item.count = Math.max(0, item.count - 1);
          newByStaff = false;
        } else {
          item.byStaff = true;
          item.count += 1;
          newByStaff = true;
        }
        if (item.count <= 0 && !item.byStaff && !item.byCustomer) {
          currentReactions.splice(existingIndex, 1);
        }
      } else {
        currentReactions.push({ emoji: targetEmoji, count: 1, byStaff: true });
        newByStaff = true;
      }

      await tx.supportMessage.update({
        where: { id: BigInt(messageId) },
        data: { reactions: JSON.stringify(currentReactions) },
      });

      // Call Telegram setMessageReaction
      const tgMsgId = msg.telegramMessageId || msg.lastSentMessageId;
      const bot = msg.conversation.bot;
      if (tgMsgId && bot && !bot.username.startsWith("facebook:")) {
        const token = resolveBotToken(bot);
        if (token) {
          try {
            const api = createTelegramApi(token, { timeoutSeconds: 10 });
            const tgEmoji = targetEmoji.replace(/\uFE0F/g, "") as ReactionTypeEmoji["emoji"];
            const reactionList = newByStaff ? [{ type: "emoji" as const, emoji: tgEmoji }] : [];
            await api.setMessageReaction(msg.conversation.chatId, tgMsgId, reactionList).catch(err => {
              console.warn("[Telegram Reaction] Failed to set reaction:", err);
            });
          } catch (tgErr) {
            console.warn("[Telegram Reaction] API error:", tgErr);
          }
        }
      }
      return;
    }

    if (action === "claim") {
      // Any assigned agent can claim an unassigned chat or take over any chat
      await tx.supportConversation.update({ where: { id: threadId }, data: { ownerId: user.id } });
      return;
    }
    if (action === "reopen") {
      // Any assigned agent can reopen a resolved chat and take ownership
      await tx.supportConversation.update({ where: { id: threadId }, data: { resolved: false, ownerId: user.id } });
      return;
    }
    if (action === "resolve") {
      if (thread.ownerId && thread.ownerId !== user.id && !supervisor) {
        throw new InboxError(409, "Take over this conversation before resolving.");
      }
      await tx.supportConversation.update({ where: { id: threadId }, data: { resolved: true } });
      return;
    }
    if (action === "release") {
      if (thread.ownerId && thread.ownerId !== user.id && !supervisor) {
        throw new InboxError(409, "This conversation belongs to another agent.");
      }
      await tx.supportConversation.update({ where: { id: threadId }, data: { ownerId: null } });
      return;
    }
    if (action === "rename") {
      if (typeof newName !== "string" || !newName.trim() || newName.length > 100) {
        throw new InboxError(400, "Name must be between 1 and 100 characters.");
      }
      await tx.supportConversation.update({ where: { id: threadId }, data: { name: newName.trim() } });
      return;
    }
    if ((action !== "retry" && action !== "cancel") || typeof messageId !== "string" || !/^\d{1,18}$/.test(messageId))
      throw new InboxError(400, "Invalid conversation action.");
    if (thread.ownerId && thread.ownerId !== user.id && !supervisor) {
      throw new InboxError(409, "Take over this conversation before modifying its messages.");
    }
    const result = await tx.supportMessage.updateMany({
      where: { id: BigInt(messageId), conversationId: threadId, status: { in: ["FAILED", "UNCERTAIN"] } },
      data: { status: action === "retry" ? "QUEUED" : "CANCELLED", availableAt: new Date(Date.now() - 2000), lastError: null },
    });
    if (!result.count) throw new InboxError(409, "The delivery status has changed. Refresh the conversation.");
  });
}
