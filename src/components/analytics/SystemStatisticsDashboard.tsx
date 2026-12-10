"use client";

import { useState, useCallback, useEffect, useRef } from "react";
import Link from "next/link";
import { motion } from "motion/react";
import type { SerializedActivityEvent } from "@/lib/activity-service";

export type StatsTabId = "members" | "posting" | "engagement";

export interface StatsBotOption {
  id: string;
  name: string;
  username: string;
}

export interface StatsChannelOption {
  id: string;
  botId: string;
  name: string;
  telegramChatId: string;
}

export interface SystemStatisticsReport {
  postingSummary: {
    totalPosts: number;
    attemptedPosts: number;
    publishedCount: number;
    failedCount: number;
    partialCount: number;
    unknownCount: number;
    scheduledCount: number;
    draftCount: number;
    cancelledCount: number;
    successRate: number;
    failRate: number;
  };
  byPostType: Array<{
    postType: string;
    total: number;
    published: number;
    failed: number;
    successRate: number;
  }>;
  byChannel: Array<{
    channelId: string;
    channelName: string;
    telegramChatId: string;
    botId: string;
    botName: string;
    isEnabled: boolean;
    totalPosts: number;
    published: number;
    failed: number;
    scheduled: number;
    successRate: number;
    failRate: number;
    memberCount: number | null;
    memberCountUpdatedAt: string | null;
    joined: number;
    left: number;
    netDelta: number;
    totalClicks: number;
    uniqueClicks: number;
    totalReactions: number;
    avgCtr: number | null;
  }>;
  postingTrend: Array<{
    date: string;
    published: number;
    failed: number;
    clicks: number;
  }>;
  recentFailures: Array<{
    id: string;
    channelName: string;
    botName: string;
    postType: string;
    contentSnippet: string;
    status: string;
    lastError: string | null;
    createdAt: string;
    sentAt: string | null;
  }>;
  memberSummary: {
    totalCurrentMembers: number;
    channelsWithMemberCount: number;
    totalChannels: number;
    observedJoins: number;
    observedLeaves: number;
    netObservedDelta: number;
    memberTrend: Array<{ date: string; joins: number; leaves: number }>;
    snapshots: Array<{
      date: string;
      channelId: string;
      channelName: string;
      memberCount: number;
    }>;
  };
  engagementSummary: {
    totalClicks: number;
    uniqueClicks: number;
    trackedPostsCount: number;
    totalReactions: number;
    totalEngagements: number;
    avgCtrPercent: number;
    avgEngagementRatePercent: number;
    topByClicks: any[];
    topByEngagement: any[];
  };
  posts: Array<{
    id: string;
    botId: string;
    botName: string;
    botUsername: string;
    channelId: string;
    channelName: string;
    channelChatId: string;
    postType: string;
    contentSnippet: string;
    status: string;
    lastError: string | null;
    telegramMessageId: number | null;
    sentAt: string | null;
    createdAt: string;
    memberCountAtPublish: number | null;
    reachDenominator: number | null;
    viewsCount: number | null;
    clicksCount: number;
    uniqueClicksCount: number;
    ctrPercent: number | null;
    reactionsTotal: number;
    reactionCounts: Array<{ emoji: string; count: number }>;
    engagementCount: number;
    engagementRatePercent: number | null;
    hasTrackedButtons: boolean;
    buttonLinks: Array<{
      id: string;
      label: string;
      targetUrl: string;
      clicksCount: number;
      uniqueClicksCount: number;
    }>;
  }>;
}

interface SystemStatisticsDashboardProps {
  bots: StatsBotOption[];
  channels: StatsChannelOption[];
  initialReport: SystemStatisticsReport;
  initialActivityEvents?: SerializedActivityEvent[];
  initialActivityTotal?: number;
  initialActivityTotalPages?: number;
  initialTab?: StatsTabId;
  userRole: string;
}

function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    PUBLISHED: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
    PARTIAL: "bg-amber-500/15 text-amber-300 border-amber-500/30",
    FAILED: "bg-rose-500/15 text-rose-400 border-rose-500/30",
    UNKNOWN: "bg-orange-500/15 text-orange-300 border-orange-500/30",
    SCHEDULED: "bg-sky-500/15 text-[#38bdf8] border-sky-500/30",
    DRAFT: "bg-slate-800 text-slate-300 border-slate-700",
    CANCELLED: "bg-slate-800 text-slate-400 border-slate-700",
  };
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold font-mono border ${
        styles[status] || "bg-slate-800 text-slate-300 border-slate-700"
      }`}
    >
      {status}
    </span>
  );
}

function ActivityEventBadge({ evt }: { evt: SerializedActivityEvent }) {
  if (evt.eventType === "JOINED") {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
        Joined
      </span>
    );
  }
  if (evt.eventType === "LEFT") {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-rose-500/15 text-rose-400 border border-rose-500/30">
        <span className="w-1.5 h-1.5 rounded-full bg-rose-400" />
        Left
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-sky-500/15 text-sky-300 border border-sky-500/30">
      <span className="w-1.5 h-1.5 rounded-full bg-sky-400" />
      {evt.status === "joined" ? "Verified" : "Checked"}
    </span>
  );
}

export function SystemStatisticsDashboard({
  bots,
  channels,
  initialReport,
  initialActivityEvents = [],
  initialActivityTotal = 0,
  initialActivityTotalPages = 1,
  initialTab = "members",
  userRole,
}: SystemStatisticsDashboardProps) {
  const [activeTab, setActiveTab] = useState<StatsTabId>(initialTab);
  const [selectedBotId, setSelectedBotId] = useState<string>("all");
  const [selectedChannelId, setSelectedChannelId] = useState<string>("all");
  const [dateRange, setDateRange] = useState<"all" | "30d" | "7d" | "today">("all");

  // Post engagement table filters
  const [postSearch, setPostSearch] = useState<string>("");
  const [postStatus, setPostStatus] = useState<string>("all");
  const [sortBy, setSortBy] = useState<
    "recent" | "clicks" | "ctr" | "reactions" | "engagement"
  >("recent");

  // Main statistics state
  const [report, setReport] = useState<SystemStatisticsReport>(initialReport);
  const [syncing, setSyncing] = useState<boolean>(false);
  const [syncMessage, setSyncMessage] = useState<{
    type: "success" | "warning" | "error";
    text: string;
  } | null>(null);

  // Merged Channel Activity state
  const [activityEvents, setActivityEvents] =
    useState<SerializedActivityEvent[]>(initialActivityEvents);
  const [activityTotal, setActivityTotal] = useState<number>(initialActivityTotal);
  const [activityTotalPages, setActivityTotalPages] = useState<number>(
    initialActivityTotalPages
  );
  const [activityTypeFilter, setActivityTypeFilter] = useState<
    "all" | "JOINED" | "LEFT"
  >("all");
  const [activitySearch, setActivitySearch] = useState<string>("");
  const [activityPage, setActivityPage] = useState<number>(1);
  const [activityLoading, setActivityLoading] = useState<boolean>(false);

  // Views editing state
  const [editingViewsId, setEditingViewsId] = useState<string | null>(null);
  const [editingViewsVal, setEditingViewsVal] = useState<string>("");
  const [savingViews, setSavingViews] = useState<boolean>(false);

  const autoSyncTriggered = useRef(false);
  const isFirstRender = useRef(true);

  const canEditMetrics = userRole !== "VIEWER" && userRole !== "SUPPORT_AGENT";

  const filteredChannels =
    selectedBotId === "all"
      ? channels
      : channels.filter((c) => c.botId === selectedBotId);

  const fetchReport = useCallback(async () => {
    try {
      const params = new URLSearchParams({
        botId: selectedBotId,
        channelId: selectedChannelId,
        dateRange,
        q: postSearch.trim(),
        status: postStatus,
        sortBy,
      });
      const res = await fetch(`/api/analytics?${params.toString()}`, {
        cache: "no-store",
      });
      if (res.ok) {
        const data = await res.json();
        setReport(data);
      }
    } catch (err) {
      console.error("Failed to fetch statistics:", err);
    }
  }, [selectedBotId, selectedChannelId, dateRange, postSearch, postStatus, sortBy]);

  const fetchActivity = useCallback(async () => {
    setActivityLoading(true);
    try {
      const params = new URLSearchParams({
        botId: selectedBotId,
        channelId: selectedChannelId,
        eventType: activityTypeFilter,
        dateRange,
        search: activitySearch.trim(),
        page: String(activityPage),
        limit: "15",
      });
      const res = await fetch(`/api/activity?${params.toString()}`, {
        cache: "no-store",
      });
      if (res.ok) {
        const data = await res.json();
        setActivityEvents(data.events || []);
        setActivityTotal(data.total || 0);
        setActivityTotalPages(data.totalPages || 1);
      }
    } catch (err) {
      console.error("Failed to fetch channel activity:", err);
    } finally {
      setActivityLoading(false);
    }
  }, [
    selectedBotId,
    selectedChannelId,
    activityTypeFilter,
    dateRange,
    activitySearch,
    activityPage,
  ]);

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    void fetchReport();
  }, [fetchReport]);

  useEffect(() => {
    void fetchActivity();
  }, [fetchActivity]);

  const handleSyncMembers = useCallback(
    async (options?: { silent?: boolean }) => {
      if (syncing) return;
      setSyncing(true);
      if (!options?.silent) setSyncMessage(null);
      try {
        const res = await fetch("/api/analytics/sync", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            botId: selectedBotId,
            channelId: selectedChannelId,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "Sync failed");
        }
        if (!options?.silent) {
          const failedItems = (data.results || []).filter((r: any) => !r.ok);
          if (data.failedCount > 0) {
            const firstErr = failedItems[0]?.error || "Bot is not channel admin";
            setSyncMessage({
              type: "warning",
              text: `Updated ${data.syncedCount} channel(s). ${data.failedCount} skipped (${failedItems[0]?.channelName}: ${firstErr}).`,
            });
          } else {
            setSyncMessage({
              type: "success",
              text: `Updated live member counts for ${data.syncedCount} channel(s).`,
            });
          }
        }
        await fetchReport();
      } catch (err: any) {
        if (!options?.silent) {
          setSyncMessage({
            type: "error",
            text: err.message || "Could not sync member counts.",
          });
        }
      } finally {
        setSyncing(false);
      }
    },
    [syncing, selectedBotId, selectedChannelId, fetchReport]
  );

  // Automatically sync live Telegram member counts on first visit if unsynced
  useEffect(() => {
    if (
      !autoSyncTriggered.current &&
      initialReport.memberSummary.totalChannels > 0 &&
      initialReport.memberSummary.channelsWithMemberCount === 0
    ) {
      autoSyncTriggered.current = true;
      void handleSyncMembers({ silent: true });
    }
  }, [
    initialReport.memberSummary.totalChannels,
    initialReport.memberSummary.channelsWithMemberCount,
    handleSyncMembers,
  ]);

  const handleSaveViews = async (postId: string) => {
    if (savingViews) return;
    setSavingViews(true);
    try {
      const trimmed = editingViewsVal.trim();
      const viewsCount = trimmed === "" ? null : Number(trimmed);
      const res = await fetch(`/api/analytics/posts/${postId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ viewsCount }),
      });
      if (res.ok) {
        setEditingViewsId(null);
        await fetchReport();
      }
    } finally {
      setSavingViews(false);
    }
  };

  const { postingSummary, memberSummary, engagementSummary } = report;
  const totalFailedGroup =
    postingSummary.failedCount +
    postingSummary.partialCount +
    postingSummary.unknownCount;

  const maxChannelMembers = Math.max(
    1,
    ...report.byChannel.map((c) => c.memberCount ?? 0)
  );

  return (
    <div className="space-y-5">
      {/* Compact Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
            Channel Statistics
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Live channel member counts, join/leave activity, posting delivery, and post clicks.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleSyncMembers()}
            disabled={syncing}
            className="text-xs py-2 px-3.5 rounded-xl bg-[#0c2538] hover:bg-[#13354f] text-[#38bdf8] border border-sky-500/35 font-semibold transition cursor-pointer disabled:opacity-50"
          >
            {syncing ? "Syncing Members..." : "🔄 Sync Live Members"}
          </button>
          <Link
            href="/posts"
            className="text-xs py-2 px-3.5 rounded-xl bg-[#111725] hover:bg-[#182135] text-slate-200 border border-white/[0.08] font-medium transition"
          >
            + New Post
          </Link>
        </div>
      </div>

      {/* Sync Result Banner */}
      {syncMessage && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center justify-between gap-2 ${
            syncMessage.type === "success"
              ? "bg-emerald-950/35 border-emerald-500/35 text-emerald-300"
              : syncMessage.type === "warning"
              ? "bg-amber-950/35 border-amber-500/35 text-amber-200"
              : "bg-rose-950/35 border-rose-500/35 text-rose-300"
          }`}
        >
          <span>{syncMessage.text}</span>
          <button
            type="button"
            onClick={() => setSyncMessage(null)}
            className="opacity-70 hover:opacity-100 px-1.5 cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {/* Clean Top Filters + Section Tabs */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        {/* 3 Focused Tabs */}
        <div className="flex items-center p-1 rounded-xl bg-[#090d16] border border-white/[0.08] overflow-x-auto max-w-full w-fit shadow-inner">
          {(
            [
              { id: "members", icon: "👥", label: "Channel Members & Activity" },
              { id: "posting", icon: "🚀", label: "Posting Reports" },
              { id: "engagement", icon: "⚡", label: "Post Clicks & Engagement" },
            ] as const
          ).map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`relative flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  active ? "text-slate-950 font-bold" : "text-slate-400 hover:text-white"
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="stats-tab-pill"
                    transition={{ type: "spring", stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-lg bg-[#38bdf8] shadow-[0_2px_14px_rgba(56,189,248,0.35)]"
                    aria-hidden="true"
                  />
                )}
                <span className="relative z-10">{tab.icon}</span>
                <span className="relative z-10">{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Compact Inline Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <select
            aria-label="Bot Filter"
            value={selectedBotId}
            onChange={(e) => {
              setSelectedBotId(e.target.value);
              setSelectedChannelId("all");
              setActivityPage(1);
            }}
            className="text-xs h-9 px-3 rounded-xl bg-[#0f1420] border border-white/[0.08] text-white font-medium focus:outline-none focus:border-[#38bdf8] cursor-pointer"
          >
            <option value="all" className="bg-[#0f1420]">
              All Bots
            </option>
            {bots.map((b) => (
              <option key={b.id} value={b.id} className="bg-[#0f1420]">
                {b.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Channel Filter"
            value={selectedChannelId}
            onChange={(e) => {
              setSelectedChannelId(e.target.value);
              setActivityPage(1);
            }}
            className="text-xs h-9 px-3 rounded-xl bg-[#0f1420] border border-white/[0.08] text-white font-medium focus:outline-none focus:border-[#38bdf8] cursor-pointer"
          >
            <option value="all" className="bg-[#0f1420]">
              All Channels
            </option>
            {filteredChannels.map((ch) => (
              <option key={ch.id} value={ch.id} className="bg-[#0f1420]">
                {ch.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Date Range"
            value={dateRange}
            onChange={(e) => {
              setDateRange(e.target.value as any);
              setActivityPage(1);
            }}
            className="text-xs h-9 px-3 rounded-xl bg-[#0f1420] border border-white/[0.08] text-white font-medium focus:outline-none focus:border-[#38bdf8] cursor-pointer"
          >
            <option value="all" className="bg-[#0f1420]">
              All Time
            </option>
            <option value="30d" className="bg-[#0f1420]">
              Last 30 Days
            </option>
            <option value="7d" className="bg-[#0f1420]">
              Last 7 Days
            </option>
            <option value="today" className="bg-[#0f1420]">
              Today
            </option>
          </select>
        </div>
      </div>

      {/* 4 Clean KPI Cards (Member-First!) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* 1. Total Channel Members */}
        <div className="hw-surface p-5 rounded-2xl space-y-1.5 border border-sky-500/25">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-sky-300 uppercase tracking-wider">
              Total Members
            </span>
            <span className="text-[10px] px-2 py-0.5 rounded-full font-mono bg-sky-500/15 text-[#38bdf8] border border-sky-500/30">
              {syncing
                ? "Syncing..."
                : `${memberSummary.channelsWithMemberCount}/${memberSummary.totalChannels} channels`}
            </span>
          </div>
          <div className="text-3xl font-extrabold text-white tabular-nums">
            {memberSummary.totalCurrentMembers.toLocaleString()}
          </div>
          <p className="text-[11px] text-slate-400">
            Current subscribers across channels
          </p>
        </div>

        {/* 2. Member Growth (Joins / Leaves) */}
        <div className="hw-surface p-5 rounded-2xl space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
              Member Growth
            </span>
            <span
              className={`text-[10px] px-2 py-0.5 rounded-full font-mono border ${
                memberSummary.netObservedDelta >= 0
                  ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/25"
                  : "bg-rose-500/10 text-rose-400 border-rose-500/25"
              }`}
            >
              Net {memberSummary.netObservedDelta >= 0 ? `+${memberSummary.netObservedDelta}` : memberSummary.netObservedDelta}
            </span>
          </div>
          <div className="text-2xl font-extrabold tabular-nums flex items-baseline gap-2 pt-1">
            <span className="text-emerald-400">+{memberSummary.observedJoins.toLocaleString()}</span>
            <span className="text-slate-600 text-lg">/</span>
            <span className="text-rose-400">-{memberSummary.observedLeaves.toLocaleString()}</span>
          </div>
          <p className="text-[11px] text-slate-400">
            Joined vs Left / Removed
          </p>
        </div>

        {/* 3. Posting Success Rate */}
        <div className="hw-surface p-5 rounded-2xl space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
              Posting Success
            </span>
            <span className="text-[10px] px-2 py-0.5 rounded-full font-mono bg-emerald-500/10 text-emerald-400 border border-emerald-500/25">
              {postingSummary.totalPosts} posts
            </span>
          </div>
          <div className="text-3xl font-extrabold text-emerald-400 tabular-nums">
            {postingSummary.successRate}%
          </div>
          <p className="text-[11px] text-slate-400">
            <span className="text-white font-semibold">{postingSummary.publishedCount}</span> sent ·{" "}
            <span className={totalFailedGroup > 0 ? "text-rose-400 font-semibold" : "text-slate-400"}>
              {totalFailedGroup} failed
            </span>
          </p>
        </div>

        {/* 4. Clicks & Reactions */}
        <div className="hw-surface p-5 rounded-2xl space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
              Post Engagement
            </span>
            <span className="text-[10px] px-2 py-0.5 rounded-full font-mono bg-purple-500/10 text-purple-300 border border-purple-500/25">
              CTR {engagementSummary.avgCtrPercent}%
            </span>
          </div>
          <div className="text-3xl font-extrabold text-white tabular-nums">
            {engagementSummary.totalEngagements.toLocaleString()}
          </div>
          <p className="text-[11px] text-slate-400">
            {engagementSummary.uniqueClicks} clicks · {engagementSummary.totalReactions} reactions
          </p>
        </div>
      </div>

      {/* ============================================================ */}
      {/* TAB 1: CHANNEL MEMBERS & UNIFIED LIVE ACTIVITY               */}
      {/* ============================================================ */}
      {activeTab === "members" && (
        <div className="space-y-5">
          {/* Clean Channel Member Count Table (No clutter columns!) */}
          <div className="hw-surface rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
                  <span>👥</span>
                  <span>Channel Members</span>
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Current member count and join/leave growth for each Telegram channel.
                </p>
              </div>
              <span className="text-xs font-mono text-sky-300">
                {report.byChannel.length} channel(s)
              </span>
            </div>

            {report.byChannel.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-500">
                No channels found for the selected bot filter.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="bg-[#0b0f19] text-slate-400 font-mono text-[10px] uppercase border-b border-slate-800">
                      <th className="py-3 px-5">Channel</th>
                      <th className="py-3 px-5">Members</th>
                      <th className="py-3 px-4">Joined</th>
                      <th className="py-3 px-4">Left</th>
                      <th className="py-3 px-4">Net Growth</th>
                      <th className="py-3 px-5 text-right">Last Updated</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80">
                    {report.byChannel.map((ch) => {
                      const sharePct =
                        ch.memberCount !== null
                          ? Math.max(4, Math.round((ch.memberCount / maxChannelMembers) * 100))
                          : 0;
                      return (
                        <tr key={ch.channelId} className="hover:bg-[#141b2d]/50 transition">
                          <td className="py-3.5 px-5">
                            <div className="font-bold text-white text-sm">{ch.channelName}</div>
                            <div className="text-[11px] text-slate-400 font-mono mt-0.5">
                              {ch.telegramChatId} · <span className="text-slate-300">{ch.botName}</span>
                            </div>
                          </td>

                          <td className="py-3.5 px-5 min-w-[170px]">
                            {ch.memberCount !== null ? (
                              <div className="space-y-1.5">
                                <div className="flex items-baseline gap-1.5">
                                  <span className="font-extrabold text-white text-lg tabular-nums">
                                    {ch.memberCount.toLocaleString()}
                                  </span>
                                  <span className="text-[11px] text-slate-400">members</span>
                                </div>
                                <div className="w-28 h-1.5 rounded-full bg-slate-800 overflow-hidden">
                                  <div
                                    className="h-full bg-sky-400 rounded-full"
                                    style={{ width: `${sharePct}%` }}
                                  />
                                </div>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => void handleSyncMembers()}
                                disabled={syncing}
                                className="text-xs px-2.5 py-1 rounded-lg bg-sky-500/10 hover:bg-sky-500/20 text-sky-300 border border-sky-500/30 font-medium transition cursor-pointer"
                              >
                                {syncing ? "Syncing..." : "Sync count"}
                              </button>
                            )}
                          </td>

                          <td className="py-3.5 px-4 whitespace-nowrap font-mono font-semibold text-emerald-400">
                            +{ch.joined.toLocaleString()}
                          </td>

                          <td className="py-3.5 px-4 whitespace-nowrap font-mono font-semibold text-rose-400">
                            -{ch.left.toLocaleString()}
                          </td>

                          <td className="py-3.5 px-4 whitespace-nowrap font-mono font-bold">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] ${
                                ch.netDelta > 0
                                  ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/25"
                                  : ch.netDelta < 0
                                  ? "bg-rose-500/10 text-rose-400 border-rose-500/25"
                                  : "bg-slate-800/60 text-slate-400 border-slate-700"
                              }`}
                            >
                              {ch.netDelta >= 0 ? `+${ch.netDelta}` : ch.netDelta}
                            </span>
                          </td>

                          <td className="py-3.5 px-5 whitespace-nowrap text-right text-[11px] text-slate-400 font-mono">
                            {ch.memberCountUpdatedAt
                              ? new Date(ch.memberCountUpdatedAt).toLocaleString([], {
                                  month: "short",
                                  day: "numeric",
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })
                              : "Not synced"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Merged Live Channel Activity Feed (Clean, No Clutter!) */}
          <div className="hw-surface rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-white/[0.08] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
                  <span>⚡</span>
                  <span>Recent Member Activity</span>
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-mono bg-slate-800 text-slate-300">
                    {activityTotal.toLocaleString()}
                  </span>
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Real-time channel joins and leaves across your Telegram channels.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center p-1 rounded-xl bg-[#090d16] border border-slate-800">
                  {(
                    [
                      { id: "all", label: "All" },
                      { id: "JOINED", label: "Joined" },
                      { id: "LEFT", label: "Left" },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => {
                        setActivityTypeFilter(f.id);
                        setActivityPage(1);
                      }}
                      className={`px-3 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                        activityTypeFilter === f.id
                          ? "bg-sky-500/20 text-sky-300 border border-sky-500/35"
                          : "text-slate-400 hover:text-white"
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                <input
                  type="search"
                  placeholder="Search member or @username..."
                  value={activitySearch}
                  onChange={(e) => {
                    setActivitySearch(e.target.value);
                    setActivityPage(1);
                  }}
                  className="text-xs h-8 px-3 rounded-xl bg-[#0d121c] border border-slate-800 text-white placeholder-slate-500 focus:outline-none focus:border-[#38bdf8] w-52"
                />
              </div>
            </div>

            {activityLoading && activityEvents.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-400">
                Loading member activity...
              </div>
            ) : activityEvents.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-500">
                No join or leave events match your current filters.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="bg-[#0b0f19] text-slate-400 font-mono text-[10px] uppercase border-b border-slate-800">
                      <th className="py-3 px-5">Time</th>
                      <th className="py-3 px-4">Event</th>
                      <th className="py-3 px-4">Member</th>
                      <th className="py-3 px-5">Channel</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80">
                    {activityEvents.map((evt) => (
                      <tr key={evt.id} className="hover:bg-[#141b2d]/50 transition">
                        <td className="py-3 px-5 whitespace-nowrap font-mono text-[11px] text-slate-400">
                          {new Date(evt.createdAt).toLocaleString([], {
                            month: "short",
                            day: "numeric",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <ActivityEventBadge evt={evt} />
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-white">
                            {evt.userDisplayName}
                          </div>
                          <div className="text-[11px] text-slate-400 font-mono">
                            {evt.username ? `@${evt.username} · ` : ""}ID: {evt.telegramUserId}
                          </div>
                        </td>
                        <td className="py-3 px-5">
                          <div className="font-semibold text-white">
                            {evt.channelName || evt.channelTitle || evt.telegramChatId}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {evt.botName || "Bot"}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {activityTotalPages > 1 && (
              <div className="px-5 py-3 border-t border-white/[0.08] flex items-center justify-between text-xs text-slate-400">
                <span>
                  Page {activityPage} of {activityTotalPages}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={activityPage <= 1 || activityLoading}
                    onClick={() => setActivityPage((p) => Math.max(1, p - 1))}
                    className="px-3 py-1.5 rounded-lg bg-[#0d121c] border border-slate-800 text-slate-200 hover:border-sky-500/40 disabled:opacity-40 cursor-pointer"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={activityPage >= activityTotalPages || activityLoading}
                    onClick={() => setActivityPage((p) => p + 1)}
                    className="px-3 py-1.5 rounded-lg bg-[#0d121c] border border-slate-800 text-slate-200 hover:border-sky-500/40 disabled:opacity-40 cursor-pointer"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* TAB 2: POSTING REPORTS (SUCCESS / FAIL RATES)                */}
      {/* ============================================================ */}
      {activeTab === "posting" && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Daily Posting Outcome Bar Chart */}
            <div className="lg:col-span-2 hw-surface p-5 sm:p-6 rounded-2xl space-y-4">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div>
                  <h2 className="text-sm font-bold text-white flex items-center gap-2">
                    <span>🚀</span>
                    <span>Daily Posting Outcomes</span>
                  </h2>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Published vs failed posts per day
                  </p>
                </div>
                <div className="flex items-center gap-3 text-xs font-mono">
                  <span className="text-emerald-400">
                    ✓ {postingSummary.publishedCount} Published
                  </span>
                  <span className="text-rose-400">✕ {totalFailedGroup} Failed</span>
                </div>
              </div>

              <div className="overflow-x-auto">
                <div className="min-w-[460px] flex items-end gap-2 h-44 pt-6 border-b border-slate-800 pb-2 px-2 bg-[#0b0f19]/40 rounded-xl">
                  {report.postingTrend.map((d) => {
                    const maxVal = Math.max(
                      1,
                      ...report.postingTrend.map((x) => Math.max(x.published, x.failed))
                    );
                    const pubH = Math.round((d.published / maxVal) * 100);
                    const failH = Math.round((d.failed / maxVal) * 100);
                    return (
                      <div
                        key={d.date}
                        className="flex-1 flex flex-col items-center gap-1 h-full justify-end group"
                      >
                        <div className="w-full flex items-end justify-center gap-1">
                          <div
                            style={{ height: `${Math.max(d.published > 0 ? 6 : 2, pubH)}px` }}
                            className={`w-1/2 rounded-t-sm transition-all ${
                              d.published > 0 ? "bg-emerald-500/85" : "bg-slate-800/60"
                            }`}
                            title={`${d.date}: ${d.published} published`}
                          />
                          <div
                            style={{ height: `${Math.max(d.failed > 0 ? 6 : 2, failH)}px` }}
                            className={`w-1/2 rounded-t-sm transition-all ${
                              d.failed > 0 ? "bg-rose-500/85" : "bg-slate-800/40"
                            }`}
                            title={`${d.date}: ${d.failed} failed`}
                          />
                        </div>
                        <span className="text-[9px] text-slate-400 font-mono whitespace-nowrap">
                          {d.date.slice(5)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Post Type Breakdown */}
            <div className="hw-surface p-5 sm:p-6 rounded-2xl space-y-4">
              <div>
                <h2 className="text-sm font-bold text-white flex items-center gap-2">
                  <span>📦</span>
                  <span>By Post Type</span>
                </h2>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Success rate by media format
                </p>
              </div>

              {report.byPostType.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500 border border-dashed border-slate-800 rounded-xl">
                  No posts yet.
                </div>
              ) : (
                <div className="space-y-3">
                  {report.byPostType.map((pt) => (
                    <div
                      key={pt.postType}
                      className="p-3 rounded-xl bg-[#0b0f19] border border-slate-800/80 space-y-1.5"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-mono font-semibold text-white">
                          {pt.postType}
                        </span>
                        <span className="font-mono text-emerald-400 font-bold">
                          {pt.successRate}%
                        </span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                        <div
                          className="h-full bg-emerald-500 rounded-full"
                          style={{ width: `${pt.successRate}%` }}
                        />
                      </div>
                      <div className="flex items-center justify-between text-[10px] text-slate-400 font-mono">
                        <span>{pt.total} total</span>
                        <span>
                          {pt.published} ok · {pt.failed} fail
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Failed Delivery Error Log */}
          {report.recentFailures.length > 0 && (
            <div className="hw-surface rounded-2xl overflow-hidden border border-rose-500/20">
              <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between bg-rose-950/15">
                <h3 className="text-sm font-bold text-rose-300">
                  ⚠️ Failed Post Delivery Log ({report.recentFailures.length})
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="bg-[#0b0f19] text-slate-400 font-mono text-[10px] uppercase border-b border-slate-800">
                      <th className="py-2.5 px-4">Channel</th>
                      <th className="py-2.5 px-4">Post</th>
                      <th className="py-2.5 px-4">Status</th>
                      <th className="py-2.5 px-4">Error</th>
                      <th className="py-2.5 px-4">Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {report.recentFailures.map((f) => (
                      <tr key={f.id} className="hover:bg-[#121929]/60">
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="font-semibold text-white">{f.channelName}</div>
                          <div className="text-[10px] text-slate-400">{f.botName}</div>
                        </td>
                        <td className="py-3 px-4 max-w-[220px]">
                          <span className="text-slate-300 truncate block">
                            {f.contentSnippet}
                          </span>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <StatusBadge status={f.status} />
                        </td>
                        <td className="py-3 px-4 text-rose-300 max-w-[360px] break-words">
                          {f.lastError || "Unknown failure"}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap text-slate-400 font-mono text-[11px]">
                          {new Date(f.sentAt || f.createdAt).toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ============================================================ */}
      {/* TAB 3: POST CLICKS (CTR) & ENGAGEMENT                        */}
      {/* ============================================================ */}
      {activeTab === "engagement" && (
        <div className="hw-surface rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-white/[0.08] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-white flex items-center gap-2">
                <span>⚡</span>
                <span>Per-Post Clicks (CTR) &amp; Reactions</span>
              </h2>
              <p className="text-[11px] text-slate-400 mt-0.5">
                {report.posts.length} channel post(s)
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                type="search"
                placeholder="Search post or channel..."
                value={postSearch}
                onChange={(e) => setPostSearch(e.target.value)}
                className="text-xs py-1.5 px-3 rounded-xl bg-[#0d121c] border border-slate-800 text-white placeholder-slate-500 focus:outline-none focus:border-[#38bdf8] w-48"
              />
              <select
                value={postStatus}
                onChange={(e) => setPostStatus(e.target.value)}
                className="text-xs py-1.5 px-3 rounded-xl bg-[#0d121c] border border-slate-800 text-white focus:outline-none focus:border-[#38bdf8] cursor-pointer"
              >
                <option value="all" className="bg-[#0f1420]">All Statuses</option>
                <option value="PUBLISHED" className="bg-[#0f1420]">Published</option>
                <option value="FAILED" className="bg-[#0f1420]">Failed</option>
                <option value="SCHEDULED" className="bg-[#0f1420]">Scheduled</option>
                <option value="DRAFT" className="bg-[#0f1420]">Draft</option>
              </select>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as any)}
                className="text-xs py-1.5 px-3 rounded-xl bg-[#0d121c] border border-slate-800 text-white focus:outline-none focus:border-[#38bdf8] cursor-pointer"
              >
                <option value="recent" className="bg-[#0f1420]">Most Recent</option>
                <option value="clicks" className="bg-[#0f1420]">Most Clicks</option>
                <option value="ctr" className="bg-[#0f1420]">Highest CTR %</option>
                <option value="reactions" className="bg-[#0f1420]">Most Reactions</option>
                <option value="engagement" className="bg-[#0f1420]">Top Engagement</option>
              </select>
            </div>
          </div>

          {report.posts.length === 0 ? (
            <div className="py-14 text-center space-y-2">
              <p className="text-sm font-semibold text-white">No channel posts found</p>
              <p className="text-xs text-slate-400">
                Publish a post from Channel Posts to track clicks and reactions.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-[#0b0f19] text-slate-400 font-mono text-[10px] uppercase border-b border-slate-800">
                    <th className="py-3 px-4">Post &amp; Channel</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Reach / Views</th>
                    <th className="py-3 px-4">Clicks</th>
                    <th className="py-3 px-4">CTR %</th>
                    <th className="py-3 px-4">Reactions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {report.posts.map((p) => (
                    <tr key={p.id} className="hover:bg-[#141b2d]/50 transition align-top">
                      <td className="py-3.5 px-4 max-w-[280px]">
                        <div className="flex items-center gap-1.5 mb-1">
                          <span className="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold bg-slate-800 text-sky-300 border border-slate-700">
                            {p.postType}
                          </span>
                          <span className="text-[11px] font-semibold text-white truncate">
                            {p.channelName}
                          </span>
                        </div>
                        <p className="text-slate-300 line-clamp-2 leading-relaxed">
                          {p.contentSnippet}
                        </p>
                        <div className="text-[10px] text-slate-500 font-mono mt-1">
                          {new Date(p.sentAt || p.createdAt).toLocaleString()}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <StatusBadge status={p.status} />
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="font-mono text-slate-300">
                          {p.reachDenominator !== null
                            ? `${p.reachDenominator.toLocaleString()} ${p.viewsCount ? "views" : "mbr"}`
                            : "—"}
                        </div>
                        {editingViewsId === p.id ? (
                          <div className="flex items-center gap-1 mt-1">
                            <input
                              type="number"
                              min={0}
                              value={editingViewsVal}
                              onChange={(e) => setEditingViewsVal(e.target.value)}
                              className="w-20 text-[11px] px-1.5 py-0.5 rounded bg-[#090d16] border border-sky-500/40 text-white"
                              placeholder="Views"
                              autoFocus
                            />
                            <button
                              type="button"
                              disabled={savingViews}
                              onClick={() => void handleSaveViews(p.id)}
                              className="text-[10px] px-1.5 py-0.5 rounded bg-sky-500/20 text-[#38bdf8] cursor-pointer"
                            >
                              ✓
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingViewsId(null)}
                              className="text-[10px] px-1 py-0.5 text-slate-400 cursor-pointer"
                            >
                              ✕
                            </button>
                          </div>
                        ) : (
                          canEditMetrics &&
                          p.status === "PUBLISHED" && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingViewsId(p.id);
                                setEditingViewsVal(
                                  p.viewsCount !== null ? String(p.viewsCount) : ""
                                );
                              }}
                              className="text-[10px] text-slate-400 hover:text-[#38bdf8] mt-1 cursor-pointer"
                            >
                              {p.viewsCount !== null
                                ? `👁️ ${p.viewsCount.toLocaleString()} (Edit)`
                                : "+ Set views"}
                            </button>
                          )
                        )}
                      </td>

                      <td className="py-3.5 px-4">
                        {p.hasTrackedButtons ? (
                          <div className="font-mono">
                            <span className="text-[#38bdf8] font-bold text-sm">
                              {p.clicksCount}
                            </span>
                            <span className="text-[10px] text-slate-400 ml-1">
                              ({p.uniqueClicksCount} uniq)
                            </span>
                          </div>
                        ) : (
                          <span className="text-slate-500 text-[11px]">—</span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap font-mono font-bold">
                        {p.ctrPercent !== null ? (
                          <span className="text-purple-300">{p.ctrPercent}%</span>
                        ) : (
                          <span className="text-slate-500">—</span>
                        )}
                      </td>

                      <td className="py-3.5 px-4">
                        {p.reactionsTotal > 0 ? (
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-mono font-bold text-amber-300">
                              {p.reactionsTotal}
                            </span>
                            {p.reactionCounts.slice(0, 4).map((r, idx) => (
                              <span
                                key={idx}
                                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[10px] bg-white/[0.05] text-slate-200"
                              >
                                <span>{r.emoji}</span>
                                <span className="font-mono">{r.count}</span>
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-slate-500 font-mono">0</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
