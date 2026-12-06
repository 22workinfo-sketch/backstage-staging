import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { prisma } from "../src/lib/prisma";
import { COOKIE_NAME, createSessionToken, type AdminSession } from "../src/lib/auth";
import { createTelegramBot } from "../src/lib/bot-handlers";
import { createDraftPost, publishChannelPost } from "../src/lib/post-service";
import { recordChannelActivityEvent } from "../src/lib/activity-service";
import {
  getSystemStatisticsReport,
  prepareTrackedPostButtons,
  syncChannelMemberCounts,
} from "../src/lib/analytics-service";
import { GET as redirectGet, HEAD as redirectHead } from "../src/app/r/[code]/route";
import { GET as analyticsGet } from "../src/app/api/analytics/route";
import { PATCH as patchPostViews } from "../src/app/api/analytics/posts/[id]/route";

describe("System Statistics Dashboard, CTP Tracking, Member States & Engagement", () => {
  let botId: string;
  let otherBotId: string;
  let channelId: string;
  let secondChannelId: string;
  let superAdmin: AdminSession;
  let assignedViewer: AdminSession;
  let supportAgent: AdminSession;

  beforeEach(async () => {
    process.env.ANALYTICS_TEST_TOKEN = "1234:analytics_test_token";
    const [bot, otherBot] = await Promise.all([
      prisma.bot.create({
        data: {
          name: "Stats Bot",
          username: "stats_" + randomUUID().slice(0, 8),
          tokenEnvVar: "ANALYTICS_TEST_TOKEN",
          isActive: true,
        },
      }),
      prisma.bot.create({
        data: {
          name: "Other Bot",
          username: "other_" + randomUUID().slice(0, 8),
          tokenEnvVar: "ANALYTICS_TEST_TOKEN",
          isActive: true,
        },
      }),
    ]);
    botId = bot.id;
    otherBotId = otherBot.id;

    const [ch1, ch2] = await Promise.all([
      prisma.botChannel.create({
        data: {
          botId,
          name: "Main Channel",
          telegramChatId: "-100999000111",
          inviteLink: "https://t.me/+main_stats",
          buttonLabel: "Join Main",
          memberCount: 200,
          memberCountUpdatedAt: new Date(),
        },
      }),
      prisma.botChannel.create({
        data: {
          botId,
          name: "Private Unlinked",
          telegramChatId: "@missing_priv_ch",
          inviteLink: "https://t.me/+missing_priv",
          buttonLabel: "Join VIP",
        },
      }),
    ]);
    channelId = ch1.id;
    secondChannelId = ch2.id;

    const [sa, viewer, agent] = await Promise.all([
      prisma.adminUser.create({
        data: {
          email: `sa-${randomUUID()}@local.test`,
          passwordHash: "hash",
          role: "SUPER_ADMIN",
        },
      }),
      prisma.adminUser.create({
        data: {
          email: `viewer-${randomUUID()}@local.test`,
          passwordHash: "hash",
          role: "VIEWER",
          staffAssignments: { create: { botId } },
        },
      }),
      prisma.adminUser.create({
        data: {
          email: `agent-${randomUUID()}@local.test`,
          passwordHash: "hash",
          role: "SUPPORT_AGENT",
          staffAssignments: { create: { botId } },
        },
      }),
    ]);
    superAdmin = sa;
    assignedViewer = viewer;
    supportAgent = agent;
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await prisma.bot.deleteMany({ where: { id: { in: [botId, otherBotId] } } });
    await prisma.adminUser.deleteMany({
      where: { id: { in: [superAdmin.id, assignedViewer.id, supportAgent.id] } },
    });
    delete process.env.ANALYTICS_TEST_TOKEN;
  });

  it("wraps HTTPS buttons into /r/[code] redirects, ignores localhost/tg://, and tracks unique vs total clicks", async () => {
    const post = await createDraftPost({
      botId,
      channelId,
      postType: "TEXT",
      content: "Check our new promo!",
      buttons: [
        { label: "Open Offer", url: "https://example.com/offer?ref=1", order: 0 },
        { label: "Deep Link", url: "tg://resolve?domain=telegram", order: 1 },
      ],
      trackClicks: true,
      trackingBaseUrl: "https://botdek.io",
    });

    // Localhost tracking URL should safely skip wrapping
    const localButtons = await prepareTrackedPostButtons({
      postId: post.id,
      botId,
      channelId,
      buttons: [{ label: "Offer", url: "https://example.com/offer", order: 0 }],
      trackingBaseUrl: "http://localhost:3000",
    });
    expect(localButtons[0].url).toBe("https://example.com/offer");

    let sentKeyboard: any = null;
    const mockApi = {
      getChatMemberCount: vi.fn(async () => 250),
      sendMessage: vi.fn(async (_chatId: string, _text: string, opts: any) => {
        sentKeyboard = opts?.reply_markup?.inline_keyboard;
        return { message_id: 7001 };
      }),
    };

    const pub = await publishChannelPost(post.id, botId, superAdmin.id, mockApi);
    expect(pub.success).toBe(true);
    expect(sentKeyboard[0][0].url).toMatch(/^https:\/\/botdek\.io\/r\/[A-Za-z0-9_-]+$/);
    expect(sentKeyboard[1][0].url).toBe("tg://resolve?domain=telegram");

    const shortCode = new URL(sentKeyboard[0][0].url).pathname.split("/").pop()!;

    // User 1 clicks twice (counts as 2 total, 1 unique)
    const req1 = new NextRequest(`https://botdek.io/r/${shortCode}`, {
      headers: { "x-forwarded-for": "1.2.3.4", "user-agent": "Telegram-Android/10" },
    });
    const res1 = await redirectGet(req1, { params: { code: shortCode } });
    expect(res1.status).toBe(302);
    expect(res1.headers.get("location")).toBe("https://example.com/offer?ref=1");

    const res1Repeat = await redirectGet(req1, { params: { code: shortCode } });
    expect(res1Repeat.status).toBe(302);

    // User 2 clicks once (total 3, unique 2)
    const req2 = new NextRequest(`https://botdek.io/r/${shortCode}`, {
      headers: { "x-forwarded-for": "5.6.7.8", "user-agent": "Mozilla/5.0" },
    });
    const res2 = await redirectGet(req2, { params: { code: shortCode } });
    expect(res2.status).toBe(302);

    // Link-preview bot and HEAD should redirect 302 without inflating clicks
    const botPreviewReq = new NextRequest(`https://botdek.io/r/${shortCode}`, {
      headers: { "x-forwarded-for": "9.9.9.9", "user-agent": "TelegramBot (like TwitterBot)" },
    });
    expect((await redirectGet(botPreviewReq, { params: { code: shortCode } })).status).toBe(302);
    expect((await redirectHead(req2, { params: { code: shortCode } })).status).toBe(302);

    const report = await getSystemStatisticsReport({ botIds: [botId], dateRange: "all" });
    expect(report.engagementSummary.totalClicks).toBe(3);
    expect(report.engagementSummary.uniqueClicks).toBe(2);
    expect(report.posts[0].memberCountAtPublish).toBe(250);
    expect(report.posts[0].ctrPercent).toBe(0.8); // 2 / 250 * 100
  });

  it("computes posting success/fail rates, syncs live member counts, and ingests Telegram channel reactions", async () => {
    const okPost = await createDraftPost({
      botId,
      channelId,
      postType: "TEXT",
      content: "Published announcement",
    });
    await publishChannelPost(okPost.id, botId, superAdmin.id, {
      getChatMemberCount: async () => 500,
      sendMessage: async () => ({ message_id: 8001 }),
    });

    const failPost = await createDraftPost({
      botId,
      channelId: secondChannelId,
      postType: "TEXT",
      content: "Will fail on unlinked private channel",
    });
    await publishChannelPost(failPost.id, botId, superAdmin.id, {
      sendMessage: async () => {
        throw new Error("Bad Request: chat not found");
      },
    });

    // Ingest channel reaction count update via grammY bot handler
    const bot = createTelegramBot("1234:fixture", botId);
    await bot.handleUpdate({
      update_id: 901,
      message_reaction_count: {
        chat: { id: -100999000111, title: "Main Channel", type: "channel" },
        message_id: 8001,
        date: 1700000500,
        reactions: [
          { type: { type: "emoji", emoji: "🔥" }, total_count: 14 },
          { type: { type: "emoji", emoji: "👍" }, total_count: 6 },
        ],
      },
    } as any);

    // Record channel joins/leaves
    await recordChannelActivityEvent({
      botId,
      channelId,
      telegramChatId: "-100999000111",
      telegramUserId: 1001,
      eventType: "JOINED",
      status: "member",
      source: "TELEGRAM_UPDATE",
      updateId: 902,
    });
    await recordChannelActivityEvent({
      botId,
      channelId,
      telegramChatId: "-100999000111",
      telegramUserId: 1002,
      eventType: "LEFT",
      status: "left",
      source: "TELEGRAM_UPDATE",
      updateId: 903,
    });

    // Sync live member counts with one succeeding and one failing cleanly
    const syncRes = await syncChannelMemberCounts([botId], "all", () => ({
      getChatMemberCount: async (target: string) => {
        if (target === "-100999000111") return 520;
        throw new Error("Forbidden: bot is not a member of the channel chat");
      },
    }));
    expect(syncRes.syncedCount).toBe(1);
    expect(syncRes.failedCount).toBe(1);

    const report = await getSystemStatisticsReport({ botIds: [botId], dateRange: "all" });
    expect(report.postingSummary.publishedCount).toBe(1);
    expect(report.postingSummary.failedCount).toBe(1);
    expect(report.postingSummary.successRate).toBe(50);
    expect(report.postingSummary.failRate).toBe(50);
    expect(report.recentFailures).toHaveLength(1);
    expect(report.recentFailures[0].lastError).toContain("chat not found");
    expect(report.memberSummary.totalCurrentMembers).toBe(520);
    expect(report.memberSummary.observedJoins).toBe(1);
    expect(report.memberSummary.observedLeaves).toBe(1);
    expect(report.engagementSummary.totalReactions).toBe(20);

    const publishedEntry = report.posts.find((p) => p.id === okPost.id)!;
    expect(publishedEntry.reactionsTotal).toBe(20);
    expect(publishedEntry.engagementRatePercent).toBe(4); // 20 / 500 * 100
  });

  it("enforces role and bot-scoping guards on analytics API routes", async () => {
    const post = await createDraftPost({
      botId,
      channelId,
      postType: "TEXT",
      content: "Auth check post",
    });

    const unauthReq = new NextRequest("http://localhost:3000/api/analytics");
    expect((await analyticsGet(unauthReq)).status).toBe(401);

    const agentCookie = COOKIE_NAME + "=" + (await createSessionToken(supportAgent));
    expect(
      (
        await analyticsGet(
          new NextRequest("http://localhost:3000/api/analytics", {
            headers: { cookie: agentCookie, host: "localhost:3000" },
          })
        )
      ).status
    ).toBe(401);

    const viewerCookie = COOKIE_NAME + "=" + (await createSessionToken(assignedViewer));
    expect(
      (
        await analyticsGet(
          new NextRequest(`http://localhost:3000/api/analytics?botId=${otherBotId}`, {
            headers: { cookie: viewerCookie, host: "localhost:3000" },
          })
        )
      ).status
    ).toBe(403);

    expect(
      (
        await analyticsGet(
          new NextRequest(`http://localhost:3000/api/analytics?botId=${botId}`, {
            headers: { cookie: viewerCookie, host: "localhost:3000" },
          })
        )
      ).status
    ).toBe(200);

    // VIEWER cannot mutate optional post views
    expect(
      (
        await patchPostViews(
          new NextRequest(`http://localhost:3000/api/analytics/posts/${post.id}`, {
            method: "PATCH",
            headers: {
              cookie: viewerCookie,
              host: "localhost:3000",
              origin: "http://localhost:3000",
              "content-type": "application/json",
            },
            body: JSON.stringify({ viewsCount: 1500 }),
          }),
          { params: { id: post.id } }
        )
      ).status
    ).toBe(403);

    // SUPER_ADMIN can update post views
    const saCookie = COOKIE_NAME + "=" + (await createSessionToken(superAdmin));
    const patchRes = await patchPostViews(
      new NextRequest(`http://localhost:3000/api/analytics/posts/${post.id}`, {
        method: "PATCH",
        headers: {
          cookie: saCookie,
          host: "localhost:3000",
          origin: "http://localhost:3000",
          "content-type": "application/json",
        },
        body: JSON.stringify({ viewsCount: 1500 }),
      }),
      { params: { id: post.id } }
    );
    expect(patchRes.status).toBe(200);
    expect((await patchRes.json()).post.viewsCount).toBe(1500);
  });
});
