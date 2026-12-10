import { createHash, randomBytes } from "node:crypto";
import { prisma } from "./prisma";
import { resolveBotToken } from "./bot-service";
import { createTelegramApi } from "./telegram-client";
import { redactTokens } from "./token-encryption";
import type { InlineUrlButton } from "./post-service";

export type StatsDateRange = "today" | "7d" | "30d" | "all";
export type PostSortBy = "recent" | "clicks" | "ctr" | "reactions" | "engagement";

export interface AnalyticsFilter {
  botIds: string[];
  channelId?: string;
  dateRange?: StatsDateRange;
  search?: string;
  statusFilter?: string;
  sortBy?: PostSortBy;
}

export interface ReactionEntry {
  emoji: string;
  count: number;
  type?: string;
  customEmojiId?: string;
}

export function resolvePublicTrackingBaseUrl(candidate?: string | null): string | null {
  const candidates = [
    candidate,
    process.env.PUBLIC_APP_URL,
    process.env.APP_URL,
    process.env.NEXT_PUBLIC_APP_URL,
  ];

  for (const raw of candidates) {
    if (!raw || typeof raw !== "string") continue;
    const trimmed = raw.trim();
    if (!trimmed) continue;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== "https:") continue;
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
        continue;
      }
      return parsed.origin;
    } catch {
      continue;
    }
  }
  return null;
}

export function extractRequestOrigin(req: { headers: Headers; url?: string }): string | null {
  const protoHeader = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const hostHeader =
    req.headers.get("x-forwarded-host")?.split(",")[0]?.trim() ||
    req.headers.get("host")?.split(",")[0]?.trim();

  if (hostHeader) {
    const proto = protoHeader || (hostHeader.startsWith("localhost") || hostHeader.startsWith("127.0.0.1") ? "http" : "https");
    const resolved = resolvePublicTrackingBaseUrl(`${proto}://${hostHeader}`);
    if (resolved) return resolved;
  }

  if (req.url) {
    try {
      return resolvePublicTrackingBaseUrl(new URL(req.url).origin);
    } catch {
      return null;
    }
  }
  return null;
}

function generateShortCode(): string {
  return randomBytes(6).toString("base64url");
}

function isTrackableHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export function isAllowedRedirectTarget(url: string): boolean {
  const lower = (url || "").trim().toLowerCase();
  if (lower.startsWith("tg://")) return true;
  if (
    lower.startsWith("https://") ||
    lower.startsWith("http://127.0.0.1") ||
    lower.startsWith("http://localhost")
  ) {
    try {
      new URL(url);
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

/**
 * Wraps inline HTTPS URL buttons with tracked `/r/<shortCode>` links when click tracking is enabled
 * and a valid public HTTPS base URL is available. Preserves `tg://` links and keeps original URLs
 * untouched when no public HTTPS base URL is configured.
 */
export async function prepareTrackedPostButtons(params: {
  postId: string;
  botId: string;
  channelId: string;
  buttons: InlineUrlButton[];
  trackClicks?: boolean;
  trackingBaseUrl?: string | null;
}): Promise<InlineUrlButton[]> {
  const { postId, botId, channelId, buttons, trackClicks = true, trackingBaseUrl } = params;
  if (!buttons.length || !trackClicks) return buttons;

  let baseUrl = resolvePublicTrackingBaseUrl(trackingBaseUrl);
  if (!baseUrl) {
    try {
      const ws = await prisma.workspaceSettings.findUnique({
        where: { id: "default" },
        select: { publicAppUrl: true },
      });
      baseUrl = resolvePublicTrackingBaseUrl(ws?.publicAppUrl);
    } catch {
      // Ignore if workspace_settings table is not yet migrated
    }
  }
  if (!baseUrl) return buttons;

  const existingLinks = await prisma.channelPostLink.findMany({
    where: { postId },
  });

  const wrapped: InlineUrlButton[] = [];
  for (let i = 0; i < buttons.length; i++) {
    const btn = buttons[i];
    const order = typeof btn.order === "number" ? btn.order : i;
    if (!isTrackableHttpUrl(btn.url) || btn.url.startsWith(`${baseUrl}/r/`)) {
      wrapped.push(btn);
      continue;
    }

    let link = existingLinks.find(
      (l) => l.buttonIndex === order && l.targetUrl === btn.url
    );

    if (!link) {
      for (let attempt = 0; attempt < 5; attempt++) {
        try {
          link = await prisma.channelPostLink.create({
            data: {
              shortCode: generateShortCode(),
              postId,
              botId,
              channelId,
              buttonIndex: order,
              buttonLabel: btn.label.slice(0, 64),
              targetUrl: btn.url,
            },
          });
          break;
        } catch (err: any) {
          if (err?.code === "P2002" && attempt < 4) continue;
          throw err;
        }
      }
    }

    if (link) {
      wrapped.push({
        ...btn,
        order,
        url: `${baseUrl}/r/${link.shortCode}`,
      });
    } else {
      wrapped.push(btn);
    }
  }

  return wrapped;
}

export async function recordPostLinkClick(
  shortCode: string,
  visitorSignature: string,
  skipCount: boolean
): Promise<{ found: true; targetUrl: string } | { found: false }> {
  const link = await prisma.channelPostLink.findUnique({
    where: { shortCode },
    select: {
      id: true,
      postId: true,
      botId: true,
      channelId: true,
      targetUrl: true,
    },
  });

  if (!link || !isAllowedRedirectTarget(link.targetUrl)) {
    return { found: false };
  }

  if (!skipCount) {
    const visitorHash = createHash("sha256")
      .update(`${link.id}:${visitorSignature || "anonymous"}`)
      .digest("hex")
      .slice(0, 32);

    await prisma.$transaction(async (tx) => {
      const prior = await tx.channelPostClick.findFirst({
        where: { linkId: link.id, visitorHash },
        select: { id: true },
      });
      const isUnique = !prior;

      await tx.channelPostClick.create({
        data: {
          linkId: link.id,
          postId: link.postId,
          botId: link.botId,
          channelId: link.channelId,
          visitorHash,
          isUnique,
        },
      });

      await tx.channelPostLink.update({
        where: { id: link.id },
        data: {
          clicksCount: { increment: 1 },
          ...(isUnique ? { uniqueClicksCount: { increment: 1 } } : {}),
        },
      });
    });
  }

  return { found: true, targetUrl: link.targetUrl };
}

function normalizeReactionEntries(rawReactions: any[]): ReactionEntry[] {
  const entries: ReactionEntry[] = [];
  for (const r of rawReactions || []) {
    const count = Number(r?.total_count ?? r?.count ?? 0);
    if (!Number.isFinite(count) || count <= 0) continue;
    const type = r?.type?.type || r?.type || "emoji";
    const emoji =
      type === "emoji"
        ? String(r?.type?.emoji || r?.emoji || "👍")
        : type === "custom_emoji"
        ? "✨"
        : "⭐";
    const customEmojiId = r?.type?.custom_emoji_id || r?.customEmojiId;
    entries.push({
      emoji,
      count,
      type: String(type),
      ...(customEmojiId ? { customEmojiId: String(customEmojiId) } : {}),
    });
  }
  return entries;
}

/**
 * Persists Telegram `message_reaction_count` updates onto matching published ChannelPost records.
 */
export async function recordChannelReactionCount(params: {
  botId: string;
  chatId: string | number;
  chatUsername?: string | null;
  messageId: number;
  reactions: any[];
}): Promise<boolean> {
  const chatIdStr = String(params.chatId);
  const channelCandidates = await prisma.botChannel.findMany({
    where: {
      botId: params.botId,
      OR: [
        { telegramChatId: chatIdStr },
        ...(params.chatUsername
          ? [{ telegramChatId: { equals: `@${params.chatUsername}`, mode: "insensitive" as const } }]
          : []),
      ],
    },
    select: { id: true },
  });

  if (channelCandidates.length === 0) return false;
  const channelIds = channelCandidates.map((c) => c.id);

  // Match either primary telegramMessageId, follow-up buttonMessageId, or album items
  let post = await prisma.channelPost.findFirst({
    where: {
      botId: params.botId,
      channelId: { in: channelIds },
      OR: [
        { telegramMessageId: params.messageId },
        { buttonMessageId: params.messageId },
      ],
    },
    select: { id: true, albumMessageIds: true, reactionCounts: true },
  });

  if (!post) {
    const albumPosts = await prisma.channelPost.findMany({
      where: {
        botId: params.botId,
        channelId: { in: channelIds },
        postType: "ALBUM",
        status: { in: ["PUBLISHED", "PARTIAL"] },
      },
      orderBy: { sentAt: "desc" },
      take: 40,
      select: { id: true, albumMessageIds: true, reactionCounts: true },
    });

    post =
      albumPosts.find(
        (p) =>
          Array.isArray(p.albumMessageIds) &&
          (p.albumMessageIds as any[]).some((id) => Number(id) === params.messageId)
      ) || null;
  }

  if (!post) return false;

  const entries = normalizeReactionEntries(params.reactions);
  const total = entries.reduce((sum, item) => sum + item.count, 0);

  await prisma.channelPost.update({
    where: { id: post.id },
    data: {
      reactionCounts: entries as any,
      reactionsTotal: total,
      reactionsUpdatedAt: new Date(),
    },
  });

  return true;
}

export async function syncChannelMemberCounts(
  botIds: string[],
  channelId?: string,
  customApiFactory?: (token: string) => { getChatMemberCount: (chatId: string) => Promise<number> }
) {
  if (!botIds.length) {
    return { syncedCount: 0, failedCount: 0, results: [] as any[] };
  }

  const channels = await prisma.botChannel.findMany({
    where: {
      botId: { in: botIds },
      ...(channelId && channelId !== "all" ? { id: channelId } : {}),
    },
    include: {
      bot: {
        select: {
          id: true,
          name: true,
          username: true,
          isActive: true,
          encryptedToken: true,
          tokenEnvVar: true,
        },
      },
    },
    orderBy: { name: "asc" },
  });

  const apiByBot = new Map<string, ReturnType<typeof createTelegramApi> | { getChatMemberCount: (chatId: string) => Promise<number> }>();
  const results: Array<{
    channelId: string;
    channelName: string;
    telegramChatId: string;
    ok: boolean;
    memberCount?: number;
    error?: string;
  }> = [];

  let syncedCount = 0;
  let failedCount = 0;

  for (const ch of channels) {
    if (!ch.bot.isActive || ch.bot.username.startsWith("facebook:")) {
      continue;
    }

    let api = apiByBot.get(ch.botId);
    if (!api) {
      const token = resolveBotToken(ch.bot);
      if (!token) {
        failedCount += 1;
        results.push({
          channelId: ch.id,
          channelName: ch.name,
          telegramChatId: ch.telegramChatId,
          ok: false,
          error: "Bot token unavailable.",
        });
        continue;
      }
      api = customApiFactory ? customApiFactory(token) : createTelegramApi(token, { timeoutSeconds: 10 });
      apiByBot.set(ch.botId, api);
    }

    try {
      const normalizedChatId = /^100\d{9,17}$/.test(ch.telegramChatId.trim())
        ? `-${ch.telegramChatId.trim()}`
        : ch.telegramChatId.trim();
      const count = await api.getChatMemberCount(normalizedChatId);
      const now = new Date();

      await prisma.botChannel.update({
        where: { id: ch.id },
        data: {
          memberCount: count,
          memberCountUpdatedAt: now,
        },
      });

      const lastSnap = await prisma.channelMemberSnapshot.findFirst({
        where: { channelId: ch.id },
        orderBy: { recordedAt: "desc" },
        select: { memberCount: true, recordedAt: true },
      });

      const elapsedMs = lastSnap ? now.getTime() - lastSnap.recordedAt.getTime() : Infinity;
      if (!lastSnap || lastSnap.memberCount !== count || elapsedMs >= 15 * 60 * 1000) {
        await prisma.channelMemberSnapshot.create({
          data: {
            botId: ch.botId,
            channelId: ch.id,
            memberCount: count,
            recordedAt: now,
          },
        });
      }

      syncedCount += 1;
      results.push({
        channelId: ch.id,
        channelName: ch.name,
        telegramChatId: ch.telegramChatId,
        ok: true,
        memberCount: count,
      });
    } catch (err: any) {
      failedCount += 1;
      results.push({
        channelId: ch.id,
        channelName: ch.name,
        telegramChatId: ch.telegramChatId,
        ok: false,
        error: redactTokens(err?.message || "Could not fetch Telegram member count."),
      });
    }
  }

  return { syncedCount, failedCount, results };
}

function getDateCutoff(dateRange: StatsDateRange = "all"): Date | undefined {
  const now = new Date();
  if (dateRange === "today") {
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  }
  if (dateRange === "7d") {
    return new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  }
  if (dateRange === "30d") {
    return new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  }
  return undefined;
}

export async function getSystemStatisticsReport(filter: AnalyticsFilter) {
  const {
    botIds,
    channelId = "all",
    dateRange = "all",
    search = "",
    statusFilter = "all",
    sortBy = "recent",
  } = filter;

  if (!botIds.length) {
    return {
      postingSummary: {
        totalPosts: 0,
        attemptedPosts: 0,
        publishedCount: 0,
        failedCount: 0,
        partialCount: 0,
        unknownCount: 0,
        scheduledCount: 0,
        draftCount: 0,
        cancelledCount: 0,
        successRate: 0,
        failRate: 0,
      },
      byPostType: [],
      byChannel: [],
      postingTrend: [],
      recentFailures: [],
      memberSummary: {
        totalCurrentMembers: 0,
        channelsWithMemberCount: 0,
        totalChannels: 0,
        observedJoins: 0,
        observedLeaves: 0,
        netObservedDelta: 0,
        memberTrend: [],
        snapshots: [],
      },
      engagementSummary: {
        totalClicks: 0,
        uniqueClicks: 0,
        trackedPostsCount: 0,
        totalReactions: 0,
        totalEngagements: 0,
        avgCtrPercent: 0,
        avgEngagementRatePercent: 0,
        topByClicks: [],
        topByEngagement: [],
      },
      posts: [],
    };
  }

  const cutoff = getDateCutoff(dateRange);
  const channelScope = channelId && channelId !== "all" ? channelId : undefined;

  const [channels, postsRaw, activityEvents, snapshotsRaw] = await Promise.all([
    prisma.botChannel.findMany({
      where: {
        botId: { in: botIds },
        ...(channelScope ? { id: channelScope } : {}),
      },
      include: {
        bot: { select: { id: true, name: true, username: true } },
      },
      orderBy: [{ botId: "asc" }, { order: "asc" }],
    }),
    prisma.channelPost.findMany({
      where: {
        botId: { in: botIds },
        ...(channelScope ? { channelId: channelScope } : {}),
        ...(cutoff
          ? {
              OR: [
                { sentAt: { gte: cutoff } },
                { createdAt: { gte: cutoff } },
              ],
            }
          : {}),
      },
      include: {
        bot: { select: { id: true, name: true, username: true } },
        channel: {
          select: { id: true, name: true, telegramChatId: true, memberCount: true },
        },
        links: {
          orderBy: { buttonIndex: "asc" },
          select: {
            id: true,
            shortCode: true,
            buttonLabel: true,
            targetUrl: true,
            clicksCount: true,
            uniqueClicksCount: true,
          },
        },
      },
      orderBy: [{ sentAt: "desc" }, { createdAt: "desc" }],
    }),
    prisma.channelActivityEvent.findMany({
      where: {
        botId: { in: botIds },
        ...(channelScope ? { channelId: channelScope } : {}),
        eventType: { in: ["JOINED", "LEFT"] },
        ...(cutoff ? { createdAt: { gte: cutoff } } : {}),
      },
      select: {
        botId: true,
        channelId: true,
        telegramChatId: true,
        channelTitle: true,
        eventType: true,
        createdAt: true,
        bot: { select: { name: true } },
      },
    }),
    prisma.channelMemberSnapshot.findMany({
      where: {
        botId: { in: botIds },
        ...(channelScope ? { channelId: channelScope } : {}),
        ...(cutoff ? { recordedAt: { gte: cutoff } } : {}),
      },
      include: {
        channel: { select: { name: true } },
      },
      orderBy: { recordedAt: "asc" },
      take: 300,
    }),
  ]);

  // 1. Posting Reports (Success / Fail rates)
  let publishedCount = 0;
  let failedCount = 0;
  let partialCount = 0;
  let unknownCount = 0;
  let scheduledCount = 0;
  let draftCount = 0;
  let cancelledCount = 0;

  const typeMap = new Map<
    string,
    { postType: string; total: number; published: number; failed: number }
  >();

  for (const p of postsRaw) {
    const t = typeMap.get(p.postType) || {
      postType: p.postType,
      total: 0,
      published: 0,
      failed: 0,
    };
    t.total += 1;

    if (p.status === "PUBLISHED") {
      publishedCount += 1;
      t.published += 1;
    } else if (p.status === "FAILED") {
      failedCount += 1;
      t.failed += 1;
    } else if (p.status === "PARTIAL") {
      partialCount += 1;
      t.failed += 1;
    } else if (p.status === "UNKNOWN") {
      unknownCount += 1;
      t.failed += 1;
    } else if (p.status === "SCHEDULED") {
      scheduledCount += 1;
    } else if (p.status === "CANCELLED") {
      cancelledCount += 1;
    } else if (p.status === "DRAFT") {
      draftCount += 1;
    }

    typeMap.set(p.postType, t);
  }

  const totalFailedGroup = failedCount + partialCount + unknownCount;
  const attemptedPosts = publishedCount + totalFailedGroup;
  const successRate =
    attemptedPosts > 0 ? Number(((publishedCount / attemptedPosts) * 100).toFixed(1)) : 0;
  const failRate =
    attemptedPosts > 0 ? Number(((totalFailedGroup / attemptedPosts) * 100).toFixed(1)) : 0;

  const byPostType = Array.from(typeMap.values()).map((item) => {
    const attempted = item.published + item.failed;
    return {
      ...item,
      successRate:
        attempted > 0 ? Number(((item.published / attempted) * 100).toFixed(1)) : 0,
    };
  });

  // 2. Member Activity Aggregation
  const joinsByChannel = new Map<string, { joined: number; left: number }>();
  let observedJoins = 0;
  let observedLeaves = 0;

  const trendDays = dateRange === "today" ? 1 : dateRange === "7d" ? 7 : 14;
  const now = new Date();
  const trendStart = new Date(now.getTime() - trendDays * 24 * 60 * 60 * 1000);

  const memberDaily: Record<string, { date: string; joins: number; leaves: number }> = {};
  const postDaily: Record<string, { date: string; published: number; failed: number; clicks: number }> = {};
  for (let d = 0; d <= trendDays; d++) {
    const key = new Date(trendStart.getTime() + d * 24 * 60 * 60 * 1000)
      .toISOString()
      .split("T")[0];
    memberDaily[key] = { date: key, joins: 0, leaves: 0 };
    postDaily[key] = { date: key, published: 0, failed: 0, clicks: 0 };
  }

  const channelIdByBotAndChat = new Map<string, string>();
  const channelIdByBotAndTitle = new Map<string, string>();
  for (const ch of channels) {
    channelIdByBotAndChat.set(`${ch.botId}:${ch.telegramChatId.trim().toLowerCase()}`, ch.id);
    if (/^100\d{9,17}$/.test(ch.telegramChatId.trim())) {
      channelIdByBotAndChat.set(`${ch.botId}:-${ch.telegramChatId.trim()}`, ch.id);
    }
    channelIdByBotAndTitle.set(`${ch.botId}:${ch.name.trim().toLowerCase()}`, ch.id);
  }

  const discoveredChannels = new Map<
    string,
    {
      channelId: string;
      channelName: string;
      telegramChatId: string;
      botId: string;
      botName: string;
      joined: number;
      left: number;
    }
  >();

  for (const evt of activityEvents) {
    if (evt.eventType === "JOINED") observedJoins += 1;
    if (evt.eventType === "LEFT") observedLeaves += 1;

    const matchedChannelId =
      evt.channelId ||
      channelIdByBotAndChat.get(`${evt.botId}:${(evt.telegramChatId || "").trim().toLowerCase()}`) ||
      (evt.channelTitle
        ? channelIdByBotAndTitle.get(`${evt.botId}:${evt.channelTitle.trim().toLowerCase()}`)
        : undefined);

    if (matchedChannelId) {
      const curr = joinsByChannel.get(matchedChannelId) || { joined: 0, left: 0 };
      if (evt.eventType === "JOINED") curr.joined += 1;
      if (evt.eventType === "LEFT") curr.left += 1;
      joinsByChannel.set(matchedChannelId, curr);
    } else if (!channelScope && evt.telegramChatId) {
      const discKey = `discovered:${evt.botId}:${evt.telegramChatId}`;
      const existing = discoveredChannels.get(discKey) || {
        channelId: discKey,
        channelName: evt.channelTitle || evt.telegramChatId,
        telegramChatId: evt.telegramChatId,
        botId: evt.botId,
        botName: evt.bot?.name || "Bot",
        joined: 0,
        left: 0,
      };
      if (evt.channelTitle && existing.channelName === existing.telegramChatId) {
        existing.channelName = evt.channelTitle;
      }
      if (evt.eventType === "JOINED") existing.joined += 1;
      if (evt.eventType === "LEFT") existing.left += 1;
      discoveredChannels.set(discKey, existing);
    }

    const dayKey = evt.createdAt.toISOString().split("T")[0];
    if (memberDaily[dayKey]) {
      if (evt.eventType === "JOINED") memberDaily[dayKey].joins += 1;
      if (evt.eventType === "LEFT") memberDaily[dayKey].leaves += 1;
    }
  }

  // 3. Per-Post CTP / CTR & Engagement Calculations
  let totalClicks = 0;
  let uniqueClicks = 0;
  let trackedPostsCount = 0;
  let totalReactions = 0;
  let ctrDenominatorSum = 0;
  let ctrNumeratorSum = 0;
  let engDenominatorSum = 0;
  let engNumeratorSum = 0;

  const perChannelStats = new Map<
    string,
    {
      published: number;
      failed: number;
      scheduled: number;
      totalPosts: number;
      totalClicks: number;
      uniqueClicks: number;
      totalReactions: number;
      ctrNumer: number;
      ctrDenom: number;
    }
  >();

  const enrichedPosts = postsRaw.map((p) => {
    const postClicks = p.links.reduce((acc, l) => acc + l.clicksCount, 0);
    const postUniqueClicks = p.links.reduce((acc, l) => acc + l.uniqueClicksCount, 0);
    const hasTrackedButtons = p.links.length > 0;
    const reactionsList = Array.isArray(p.reactionCounts)
      ? (p.reactionCounts as unknown as ReactionEntry[])
      : [];
    const postReactions = p.reactionsTotal || 0;
    const reachDenominator = p.memberCountAtPublish ?? p.channel?.memberCount ?? null;
    const effectiveReach =
      p.viewsCount && p.viewsCount > 0 ? p.viewsCount : reachDenominator;

    const ctrPercent =
      hasTrackedButtons && effectiveReach && effectiveReach > 0
        ? Number(((postUniqueClicks / effectiveReach) * 100).toFixed(2))
        : null;

    const engagementCount = postReactions + postUniqueClicks;
    const engagementRatePercent =
      p.status === "PUBLISHED" && effectiveReach && effectiveReach > 0
        ? Number(((engagementCount / effectiveReach) * 100).toFixed(2))
        : null;

    totalClicks += postClicks;
    uniqueClicks += postUniqueClicks;
    totalReactions += postReactions;
    if (hasTrackedButtons) {
      trackedPostsCount += 1;
      if (effectiveReach && effectiveReach > 0) {
        ctrNumeratorSum += postUniqueClicks;
        ctrDenominatorSum += effectiveReach;
      }
    }
    if (p.status === "PUBLISHED" && effectiveReach && effectiveReach > 0) {
      engNumeratorSum += engagementCount;
      engDenominatorSum += effectiveReach;
    }

    const chStat = perChannelStats.get(p.channelId) || {
      published: 0,
      failed: 0,
      scheduled: 0,
      totalPosts: 0,
      totalClicks: 0,
      uniqueClicks: 0,
      totalReactions: 0,
      ctrNumer: 0,
      ctrDenom: 0,
    };
    chStat.totalPosts += 1;
    if (p.status === "PUBLISHED") chStat.published += 1;
    else if (["FAILED", "PARTIAL", "UNKNOWN"].includes(p.status)) chStat.failed += 1;
    else if (p.status === "SCHEDULED") chStat.scheduled += 1;
    chStat.totalClicks += postClicks;
    chStat.uniqueClicks += postUniqueClicks;
    chStat.totalReactions += postReactions;
    if (hasTrackedButtons && effectiveReach && effectiveReach > 0) {
      chStat.ctrNumer += postUniqueClicks;
      chStat.ctrDenom += effectiveReach;
    }
    perChannelStats.set(p.channelId, chStat);

    const daySource = p.sentAt || p.createdAt;
    const dayKey = daySource.toISOString().split("T")[0];
    if (postDaily[dayKey]) {
      if (p.status === "PUBLISHED") postDaily[dayKey].published += 1;
      else if (["FAILED", "PARTIAL", "UNKNOWN"].includes(p.status)) postDaily[dayKey].failed += 1;
      postDaily[dayKey].clicks += postClicks;
    }

    const rawContent = (p.content || "").trim();
    const contentSnippet =
      rawContent.slice(0, 120) ||
      (p.mediaOriginalName ? `[${p.postType}] ${p.mediaOriginalName}` : `[${p.postType} Post]`);

    return {
      id: p.id,
      botId: p.botId,
      botName: p.bot.name,
      botUsername: p.bot.username,
      channelId: p.channelId,
      channelName: p.channel?.name || "Channel",
      channelChatId: p.channel?.telegramChatId || "",
      postType: p.postType,
      contentSnippet,
      status: p.status,
      lastError: p.lastError || null,
      telegramMessageId: p.telegramMessageId ?? null,
      sentAt: p.sentAt ? p.sentAt.toISOString() : null,
      createdAt: p.createdAt.toISOString(),
      memberCountAtPublish: p.memberCountAtPublish ?? null,
      reachDenominator: effectiveReach,
      viewsCount: p.viewsCount ?? null,
      clicksCount: postClicks,
      uniqueClicksCount: postUniqueClicks,
      ctrPercent,
      reactionsTotal: postReactions,
      reactionCounts: reactionsList,
      engagementCount,
      engagementRatePercent,
      hasTrackedButtons,
      buttonLinks: p.links.map((l) => ({
        id: l.id,
        label: l.buttonLabel,
        targetUrl: l.targetUrl,
        clicksCount: l.clicksCount,
        uniqueClicksCount: l.uniqueClicksCount,
      })),
    };
  });

  const configuredByChannel = channels.map((ch) => {
    const s = perChannelStats.get(ch.id) || {
      published: 0,
      failed: 0,
      scheduled: 0,
      totalPosts: 0,
      totalClicks: 0,
      uniqueClicks: 0,
      totalReactions: 0,
      ctrNumer: 0,
      ctrDenom: 0,
    };
    const m = joinsByChannel.get(ch.id) || { joined: 0, left: 0 };
    const attempted = s.published + s.failed;
    return {
      channelId: ch.id,
      channelName: ch.name,
      telegramChatId: ch.telegramChatId,
      botId: ch.botId,
      botName: ch.bot.name,
      isEnabled: ch.isEnabled,
      totalPosts: s.totalPosts,
      published: s.published,
      failed: s.failed,
      scheduled: s.scheduled,
      successRate:
        attempted > 0 ? Number(((s.published / attempted) * 100).toFixed(1)) : 0,
      failRate:
        attempted > 0 ? Number(((s.failed / attempted) * 100).toFixed(1)) : 0,
      memberCount: ch.memberCount ?? null,
      memberCountUpdatedAt: ch.memberCountUpdatedAt
        ? ch.memberCountUpdatedAt.toISOString()
        : null,
      joined: m.joined,
      left: m.left,
      netDelta: m.joined - m.left,
      totalClicks: s.totalClicks,
      uniqueClicks: s.uniqueClicks,
      totalReactions: s.totalReactions,
      avgCtr:
        s.ctrDenom > 0 ? Number(((s.ctrNumer / s.ctrDenom) * 100).toFixed(2)) : null,
    };
  });

  const discoveredByChannel = Array.from(discoveredChannels.values()).map((d) => ({
    channelId: d.channelId,
    channelName: d.channelName,
    telegramChatId: d.telegramChatId,
    botId: d.botId,
    botName: d.botName,
    isEnabled: true,
    totalPosts: 0,
    published: 0,
    failed: 0,
    scheduled: 0,
    successRate: 0,
    failRate: 0,
    memberCount: null as number | null,
    memberCountUpdatedAt: null as string | null,
    joined: d.joined,
    left: d.left,
    netDelta: d.joined - d.left,
    totalClicks: 0,
    uniqueClicks: 0,
    totalReactions: 0,
    avgCtr: null as number | null,
  }));

  const byChannel = [...configuredByChannel, ...discoveredByChannel].sort((a, b) => {
    const aMembers = a.memberCount ?? -1;
    const bMembers = b.memberCount ?? -1;
    if (aMembers !== bMembers) return bMembers - aMembers;
    const aActivity = a.joined + a.left;
    const bActivity = b.joined + b.left;
    if (aActivity !== bActivity) return bActivity - aActivity;
    return a.channelName.localeCompare(b.channelName);
  });

  const totalCurrentMembers = channels.reduce(
    (sum, ch) => sum + (ch.memberCount ?? 0),
    0
  );
  const channelsWithMemberCount = channels.filter(
    (ch) => ch.memberCount !== null
  ).length;

  const recentFailures = enrichedPosts
    .filter((p) => ["FAILED", "PARTIAL", "UNKNOWN"].includes(p.status))
    .slice(0, 15);

  // Filter & sort per-post rows for table display
  const term = search.trim().toLowerCase();
  const filteredPosts = enrichedPosts.filter((p) => {
    if (statusFilter && statusFilter !== "all" && p.status !== statusFilter) {
      return false;
    }
    if (term) {
      const matchesText =
        p.contentSnippet.toLowerCase().includes(term) ||
        p.channelName.toLowerCase().includes(term) ||
        p.botName.toLowerCase().includes(term);
      if (!matchesText) return false;
    }
    return true;
  });

  filteredPosts.sort((a, b) => {
    if (sortBy === "clicks") return b.clicksCount - a.clicksCount || b.uniqueClicksCount - a.uniqueClicksCount;
    if (sortBy === "ctr") return (b.ctrPercent ?? -1) - (a.ctrPercent ?? -1);
    if (sortBy === "reactions") return b.reactionsTotal - a.reactionsTotal;
    if (sortBy === "engagement") return b.engagementCount - a.engagementCount;
    const da = new Date(a.sentAt || a.createdAt).getTime();
    const db = new Date(b.sentAt || b.createdAt).getTime();
    return db - da;
  });

  const topByClicks = [...enrichedPosts]
    .filter((p) => p.clicksCount > 0)
    .sort((a, b) => b.clicksCount - a.clicksCount)
    .slice(0, 3);

  const topByEngagement = [...enrichedPosts]
    .filter((p) => p.engagementCount > 0)
    .sort((a, b) => b.engagementCount - a.engagementCount)
    .slice(0, 3);

  return {
    postingSummary: {
      totalPosts: postsRaw.length,
      attemptedPosts,
      publishedCount,
      failedCount,
      partialCount,
      unknownCount,
      scheduledCount,
      draftCount,
      cancelledCount,
      successRate,
      failRate,
    },
    byPostType,
    byChannel,
    postingTrend: Object.values(postDaily).sort((a, b) => a.date.localeCompare(b.date)),
    recentFailures,
    memberSummary: {
      totalCurrentMembers,
      channelsWithMemberCount,
      totalChannels: channels.length,
      observedJoins,
      observedLeaves,
      netObservedDelta: observedJoins - observedLeaves,
      memberTrend: Object.values(memberDaily).sort((a, b) => a.date.localeCompare(b.date)),
      snapshots: snapshotsRaw.map((s) => ({
        date: s.recordedAt.toISOString(),
        channelId: s.channelId,
        channelName: s.channel.name,
        memberCount: s.memberCount,
      })),
    },
    engagementSummary: {
      totalClicks,
      uniqueClicks,
      trackedPostsCount,
      totalReactions,
      totalEngagements: totalReactions + uniqueClicks,
      avgCtrPercent:
        ctrDenominatorSum > 0
          ? Number(((ctrNumeratorSum / ctrDenominatorSum) * 100).toFixed(2))
          : 0,
      avgEngagementRatePercent:
        engDenominatorSum > 0
          ? Number(((engNumeratorSum / engDenominatorSum) * 100).toFixed(2))
          : 0,
      topByClicks,
      topByEngagement,
    },
    posts: filteredPosts.slice(0, 100),
  };
}

export async function updatePostViewsCount(
  postId: string,
  botIds: string[],
  viewsCount: number | null
) {
  const existing = await prisma.channelPost.findUnique({
    where: { id: postId },
    select: { id: true, botId: true },
  });

  if (!existing || !botIds.includes(existing.botId)) {
    throw new Error("Post not found or access denied.");
  }

  if (
    viewsCount !== null &&
    (!Number.isInteger(viewsCount) || viewsCount < 0 || viewsCount > 100_000_000)
  ) {
    throw new Error("Views count must be a non-negative integer.");
  }

  return prisma.channelPost.update({
    where: { id: postId },
    data: { viewsCount },
    select: { id: true, viewsCount: true },
  });
}
