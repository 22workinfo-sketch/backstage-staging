import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { prisma } from "../src/lib/prisma";
import { COOKIE_NAME, createSessionToken, hashPassword, type AdminSession } from "../src/lib/auth";
import { queueReply, readThread } from "../src/lib/inbox/threads";
import { deliverInboxReplies } from "../src/lib/inbox/delivery";
import { PATCH as patchThread } from "../src/app/api/inbox/[botId]/[threadId]/route";
import * as telegram from "../src/lib/telegram-client";

describe("Support Inbox Sent Message Deletion", () => {
  let botId: string;
  let admin: AdminSession;
  let peerAgent: AdminSession;
  let assignedAgent: AdminSession;
  let threadId: string;

  beforeEach(async () => {
    const suffix = randomUUID().slice(0, 8);
    process.env.DELETE_MSG_TEST_TOKEN = "123456:delete_msg_test_token";
    const pwHash = await hashPassword("TestPass123!");

    const [bot, adminRow, peerRow, assignedRow] = await Promise.all([
      prisma.bot.create({
        data: {
          name: "Delete Test Bot",
          username: `delbot_${suffix}`,
          tokenEnvVar: "DELETE_MSG_TEST_TOKEN",
          isActive: true,
          supportInboxEnabled: true,
        },
      }),
      prisma.adminUser.create({
        data: {
          email: `del_admin_${suffix}@test.local`,
          passwordHash: pwHash,
          role: "SUPER_ADMIN",
          isActive: true,
        },
      }),
      prisma.adminUser.create({
        data: {
          email: `del_peer_${suffix}@test.local`,
          passwordHash: pwHash,
          role: "SUPPORT_AGENT",
          isActive: true,
        },
      }),
      prisma.adminUser.create({
        data: {
          email: `del_agent_${suffix}@test.local`,
          passwordHash: pwHash,
          role: "SUPPORT_AGENT",
          isActive: true,
        },
      }),
    ]);

    botId = bot.id;
    admin = { id: adminRow.id, email: adminRow.email, role: "SUPER_ADMIN", tokenVersion: 1 };
    peerAgent = { id: peerRow.id, email: peerRow.email, role: "SUPPORT_AGENT", tokenVersion: 1 };
    assignedAgent = { id: assignedRow.id, email: assignedRow.email, role: "SUPPORT_AGENT", tokenVersion: 1 };

    await prisma.staffBotAssignment.createMany({
      data: [
        { userId: peerRow.id, botId },
        { userId: assignedRow.id, botId },
      ],
    });

    const conv = await prisma.supportConversation.create({
      data: {
        botId,
        chatId: "99001122",
        name: "Test Customer",
        username: "test_customer",
        ownerId: assignedRow.id,
      },
    });
    threadId = conv.id;

    await prisma.supportMessage.create({
      data: {
        conversationId: threadId,
        telegramMessageId: 500,
        status: "RECEIVED",
        body: "Customer inbound question",
      },
    });
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await prisma.bot.deleteMany({ where: { id: botId } });
    await prisma.adminUser.deleteMany({
      where: { id: { in: [admin.id, peerAgent.id, assignedAgent.id] } },
    });
  });

  it("deletes all delivered Telegram message parts and removes the sent message from DB", async () => {
    const longReply = "A".repeat(4050) + " " + "B".repeat(200);
    const queued = await queueReply(
      assignedAgent,
      botId,
      threadId,
      longReply,
      randomUUID()
    );

    let nextMsgId = 700;
    const sendFn = vi.fn(async () => ({ message_id: ++nextMsgId }));
    // Deliver part 1 and part 2
    await deliverInboxReplies(sendFn, 10, { skipRecoveryCheck: true });
    await prisma.supportMessage.update({
      where: { id: BigInt(queued.id) },
      data: { availableAt: new Date(Date.now() - 5000) },
    });
    await deliverInboxReplies(sendFn, 10, { skipRecoveryCheck: true });

    const stored = await prisma.supportMessage.findUnique({
      where: { id: BigInt(queued.id) },
    });
    expect(stored?.status).toBe("SENT");
    expect(stored?.sentMessageIds).toEqual([701, 702]);

    const fakeApi = telegram.createTelegramApi("123456:delete_msg_test_token");
    const deleteSpy = vi.spyOn(fakeApi, "deleteMessage").mockResolvedValue(true as any);
    vi.spyOn(telegram, "createTelegramApi").mockReturnValue(fakeApi);

    // Peer agent who does not own the thread is blocked (409)
    const peerCookie = `${COOKIE_NAME}=${await createSessionToken(peerAgent)}`;
    const peerReq = new NextRequest(
      `http://localhost:3000/api/inbox/${botId}/${threadId}`,
      {
        method: "PATCH",
        headers: {
          cookie: peerCookie,
          host: "localhost:3000",
          origin: "http://localhost:3000",
          "content-type": "application/json",
        },
        body: JSON.stringify({ action: "deleteMessage", messageId: queued.id }),
      }
    );
    const peerRes = await patchThread(peerReq, { params: { botId, threadId } });
    expect(peerRes.status).toBe(409);

    // Owning agent deletes the sent message
    const ownerCookie = `${COOKIE_NAME}=${await createSessionToken(assignedAgent)}`;
    const ownerReq = new NextRequest(
      `http://localhost:3000/api/inbox/${botId}/${threadId}`,
      {
        method: "PATCH",
        headers: {
          cookie: ownerCookie,
          host: "localhost:3000",
          origin: "http://localhost:3000",
          "content-type": "application/json",
        },
        body: JSON.stringify({ action: "deleteMessage", messageId: queued.id }),
      }
    );
    const ownerRes = await patchThread(ownerReq, { params: { botId, threadId } });
    expect(ownerRes.status).toBe(200);
    const body = await ownerRes.json();
    expect(body.deleted).toBe(true);
    expect(body.telegramDeletedCount).toBe(2);

    expect(deleteSpy).toHaveBeenCalledTimes(2);
    expect(deleteSpy).toHaveBeenNthCalledWith(1, "99001122", 701);
    expect(deleteSpy).toHaveBeenNthCalledWith(2, "99001122", 702);

    const threadAfter = await readThread(assignedAgent, botId, threadId, null);
    expect(threadAfter.messages.map((m) => m.status)).toEqual(["RECEIVED"]);
  });

  it("rejects deleting inbound customer messages", async () => {
    const inbound = await prisma.supportMessage.findFirst({
      where: { conversationId: threadId, status: "RECEIVED" },
    });
    const cookie = `${COOKIE_NAME}=${await createSessionToken(admin)}`;
    const req = new NextRequest(
      `http://localhost:3000/api/inbox/${botId}/${threadId}`,
      {
        method: "PATCH",
        headers: {
          cookie,
          host: "localhost:3000",
          origin: "http://localhost:3000",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          action: "deleteMessage",
          messageId: inbound!.id.toString(),
        }),
      }
    );
    const res = await patchThread(req, { params: { botId, threadId } });
    expect(res.status).toBe(400);
  });
});
