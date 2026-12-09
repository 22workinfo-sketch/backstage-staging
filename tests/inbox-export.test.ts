import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import ExcelJS from "exceljs";
import { prisma } from "../src/lib/prisma";
import { COOKIE_NAME, createSessionToken, hashPassword } from "../src/lib/auth";
import { GET as exportInboxGet } from "../src/app/api/inbox/[botId]/export/route";
import { listInboxBots } from "../src/lib/inbox/access";

describe("Support Inbox Telegram Username XLSX Export", () => {
  let botId: string;
  let adminId: string;
  let viewerId: string;
  let adminEmail: string;
  let viewerEmail: string;

  beforeEach(async () => {
    const suffix = randomUUID().slice(0, 8);
    adminEmail = `inbox_admin_${suffix}@test.local`;
    viewerEmail = `inbox_viewer_${suffix}@test.local`;
    const pwHash = await hashPassword("TestPass123!");

    const [bot, admin, viewer] = await Promise.all([
      prisma.bot.create({
        data: {
          name: "Myan Support",
          username: `support_${suffix}`,
          isActive: true,
          supportInboxEnabled: true,
        },
      }),
      prisma.adminUser.create({
        data: {
          email: adminEmail,
          passwordHash: pwHash,
          role: "SUPER_ADMIN",
          isActive: true,
        },
      }),
      prisma.adminUser.create({
        data: {
          email: viewerEmail,
          passwordHash: pwHash,
          role: "SUPPORT_AGENT",
          isActive: true,
        },
      }),
    ]);

    botId = bot.id;
    adminId = admin.id;
    viewerId = viewer.id;

    const conv1 = await prisma.supportConversation.create({
      data: {
        botId,
        chatId: "700111222",
        name: "Kaung Kaung 007",
        username: "Kaung383",
        resolved: false,
        lastActivityAt: new Date(),
      },
    });

    const conv2 = await prisma.supportConversation.create({
      data: {
        botId,
        chatId: "700333444",
        name: "Soe Thiha",
        username: null,
        resolved: false,
        lastActivityAt: new Date(Date.now() - 60000),
      },
    });

    await prisma.supportMessage.createMany({
      data: [
        {
          conversationId: conv1.id,
          telegramMessageId: 101,
          status: "RECEIVED",
          body: "Hello support",
        },
        {
          conversationId: conv2.id,
          telegramMessageId: 102,
          status: "RECEIVED",
          body: "No username user",
        },
      ],
    });
  });

  afterEach(async () => {
    await prisma.bot.deleteMany({ where: { id: botId } });
    await prisma.adminUser.deleteMany({ where: { id: { in: [adminId, viewerId] } } });
  });

  it("blocks unauthenticated and unassigned users from exporting", async () => {
    const unauthReq = new NextRequest(`http://localhost:3000/api/inbox/${botId}/export`);
    const unauthRes = await exportInboxGet(unauthReq, { params: { botId } });
    expect(unauthRes.status).toBe(401);

    const unassignedToken = await createSessionToken({
      id: viewerId,
      email: viewerEmail,
      role: "SUPPORT_AGENT",
      tokenVersion: 1,
    });
    const unassignedReq = new NextRequest(`http://localhost:3000/api/inbox/${botId}/export`, {
      headers: { cookie: `${COOKIE_NAME}=${unassignedToken}` },
    });
    const unassignedRes = await exportInboxGet(unassignedReq, { params: { botId } });
    expect(unassignedRes.status).toBe(404);
  });

  it("exports visible conversations and @usernames as a valid .xlsx spreadsheet", async () => {
    const adminToken = await createSessionToken({
      id: adminId,
      email: adminEmail,
      role: "SUPER_ADMIN",
      tokenVersion: 1,
    });

    const req = new NextRequest(
      `http://localhost:3000/api/inbox/${botId}/export?filter=all`,
      {
        headers: { cookie: `${COOKIE_NAME}=${adminToken}` },
      }
    );

    const res = await exportInboxGet(req, { params: { botId } });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe(
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    expect(res.headers.get("content-disposition")).toMatch(/\.xlsx"$/);

    const arrayBuffer = await res.arrayBuffer();
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(arrayBuffer);

    const sheet = workbook.getWorksheet("Telegram Usernames");
    expect(sheet).toBeDefined();
    expect(sheet!.rowCount).toBe(3); // 1 header + 2 conversations

    expect(sheet!.getRow(2).getCell(2).value).toBe("Kaung Kaung 007");
    expect(sheet!.getRow(2).getCell(3).value).toBe("@Kaung383");
    expect(sheet!.getRow(2).getCell(4).value).toBe("700111222");
    expect(sheet!.getRow(3).getCell(2).value).toBe("Soe Thiha");
    expect(sheet!.getRow(3).getCell(3).value).toBe("");

    // Filtered export by @username
    const filteredReq = new NextRequest(
      `http://localhost:3000/api/inbox/${botId}/export?filter=all&q=Kaung383`,
      {
        headers: { cookie: `${COOKIE_NAME}=${adminToken}` },
      }
    );
    const filteredRes = await exportInboxGet(filteredReq, { params: { botId } });
    expect(filteredRes.status).toBe(200);
    const filteredWb = new ExcelJS.Workbook();
    await filteredWb.xlsx.load(await filteredRes.arrayBuffer());
    const filteredSheet = filteredWb.getWorksheet("Telegram Usernames");
    expect(filteredSheet!.rowCount).toBe(2); // 1 header + 1 match
  });

  it("prioritizes Myan Service Support as the first default bot in Support Inbox", async () => {
    const suffix = randomUUID().slice(0, 8);
    const [goodWin, myanService] = await Promise.all([
      prisma.bot.create({
        data: {
          name: "Good Win Support",
          username: `goodwin_${suffix}`,
          isActive: true,
          supportInboxEnabled: true,
        },
      }),
      prisma.bot.create({
        data: {
          name: "Myan Service Support",
          username: `myansvc_${suffix}`,
          isActive: true,
          supportInboxEnabled: true,
        },
      }),
    ]);

    try {
      const bots = await listInboxBots({
        id: adminId,
        email: adminEmail,
        role: "SUPER_ADMIN",
        tokenVersion: 1,
      });
      const myanIdx = bots.findIndex((b) => b.id === myanService.id);
      const goodWinIdx = bots.findIndex((b) => b.id === goodWin.id);
      expect(myanIdx).toBe(0);
      expect(myanIdx).toBeLessThan(goodWinIdx);
    } finally {
      await prisma.bot.deleteMany({ where: { id: { in: [goodWin.id, myanService.id] } } });
    }
  });
});
