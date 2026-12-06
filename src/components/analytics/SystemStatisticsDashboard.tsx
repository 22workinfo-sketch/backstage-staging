"use client";

import { useState, useCallback, useEffect } from "react";
import Link from "next/link";
import { motion } from "motion/react";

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

export function SystemStatisticsDashboard({
  bots,
  channels,
  initialReport,
  userRole,
}: SystemStatisticsDashboardProps) {
  const [activeTab, setActiveTab] = useState<
    "all" | "posting" | "members" | "engagement"
  >("all");
  const [selectedBotId, setSelectedBotId] = useState<string>("all");
  const [selectedChannelId, setSelectedChannelId] = useState<string>("all");
  const [dateRange, setDateRange] = useState<"all" | "30d" | "7d" | "today">("all");
  const [postSearch, setPostSearch] = useState<string>("");
  const [postStatus, setPostStatus] = useState<string>("all");
  const [sortBy, setSortBy] = useState<
    "recent" | "clicks" | "ctr" | "reactions" | "engagement"
  >("recent");

  const [report, setReport] = useState<SystemStatisticsReport>(initialReport);
  const [loading, setLoading] = useState<boolean>(false);
  const [syncing, setSyncing] = useState<boolean>(false);
  const [syncMessage, setSyncMessage] = useState<{
    type: "success" | "warning" | "error";
    text: string;
  } | null>(null);

  const [editingViewsId, setEditingViewsId] = useState<string | null>(null);
  const [editingViewsVal, setEditingViewsVal] = useState<string>("");
  const [savingViews, setSavingViews] = useState<boolean>(false);

  const canEditMetrics = userRole !== "VIEWER" && userRole !== "SUPPORT_AGENT";

  const filteredChannels =
    selectedBotId === "all"
      ? channels
      : channels.filter((c) => c.botId === selectedBotId);

  const fetchReport = useCallback(async () => {
    setLoading(true);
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
    } finally {
      setLoading(false);
    }
  }, [selectedBotId, selectedChannelId, dateRange, postSearch, postStatus, sortBy]);

  useEffect(() => {
    void fetchReport();
  }, [fetchReport]);

  const handleSyncMembers = async () => {
    if (syncing) return;
    setSyncing(true);
    setSyncMessage(null);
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
      const failedItems = (data.results || []).filter((r: any) => !r.ok);
      if (data.failedCount > 0) {
        const firstErr = failedItems[0]?.error || "Permission or chat error";
        setSyncMessage({
          type: "warning",
          text: `Synced ${data.syncedCount} channel(s); ${data.failedCount} could not be synced (${failedItems[0]?.channelName}: ${firstErr}).`,
        });
      } else {
        setSyncMessage({
          type: "success",
          text: `Synced live Telegram subscriber counts for ${data.syncedCount} channel(s).`,
        });
      }
      await fetchReport();
    } catch (err: any) {
      setSyncMessage({
        type: "error",
        text: err.message || "Could not sync member counts.",
      });
    } finally {
      setSyncing(false);
    }
  };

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

  return (
    <div className="space-y-6">
      {/* Header & Segmented Control */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-1">
        <div>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider bg-sky-500/10 text-[#38bdf8] border border-sky-500/25 mb-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-[#38bdf8] animate-pulse" />
            Channel Analytics & Reports
          </span>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
            System Statistics Dashboard
          </h1>
          <p className="text-xs text-slate-400 mt-1 max-w-2xl">
            Track Telegram channel posting success/fail rates, live subscriber states, per-post CTP/CTR clicks, and post engagement.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => void handleSyncMembers()}
            disabled={syncing}
            className="text-xs py-2 px-3.5 rounded-xl bg-[#0c2538] hover:bg-[#13354f] text-[#38bdf8] border border-sky-500/35 font-semibold transition cursor-pointer disabled:opacity-50"
          >
            {syncing ? "Syncing Telegram..." : "🔄 Sync Live Members"}
          </button>
          <Link
            href="/posts"
            className="text-xs py-2 px-3.5 rounded-xl bg-[#111725] hover:bg-[#182135] text-slate-200 border border-white/[0.08] font-medium transition"
          >
            + Create Channel Post
          </Link>
        </div>
      </div>

      {/* Section View Tabs */}
      <div className="flex items-center p-1 rounded-xl bg-[#090d16] border border-white/[0.08] overflow-x-auto max-w-full w-fit shadow-inner">
        {(
          [
            { id: "all", icon: "📋", label: "All Statistics" },
            { id: "posting", icon: "🚀", label: "Posting Reports" },
            { id: "members", icon: "👥", label: "Member States" },
            { id: "engagement", icon: "⚡", label: "CTP & Engagement" },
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

      {/* Global Filters */}
      <div className="hw-surface p-4 sm:p-5 rounded-2xl">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
              🤖 Bot Filter
            </label>
            <select
              value={selectedBotId}
              onChange={(e) => {
                setSelectedBotId(e.target.value);
                setSelectedChannelId("all");
              }}
              className="text-xs min-h-[38px] w-full py-2 px-3 rounded-xl bg-[#0d121c] border border-slate-800 text-white font-medium focus:outline-none focus:border-[#38bdf8] cursor-pointer"
            >
              <option value="all" className="bg-[#0f1420]">
                All Assigned Bots
              </option>
              {bots.map((b) => (
                <option key={b.id} value={b.id} className="bg-[#0f1420]">
                  {b.name} (@{b.username})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
              📢 Target Channel
            </label>
            <select
              value={selectedChannelId}
              onChange={(e) => setSelectedChannelId(e.target.value)}
              className="text-xs min-h-[38px] w-full py-2 px-3 rounded-xl bg-[#0d121c] border border-slate-800 text-white font-medium focus:outline-none focus:border-[#38bdf8] cursor-pointer"
            >
              <option value="all" className="bg-[#0f1420]">
                All Channels
              </option>
              {filteredChannels.map((ch) => (
                <option key={ch.id} value={ch.id} className="bg-[#0f1420]">
                  {ch.name} ({ch.telegramChatId})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
              📅 Date Range
            </label>
            <select
              value={dateRange}
              onChange={(e) => setDateRange(e.target.value as any)}
              className="text-xs min-h-[38px] w-full py-2 px-3 rounded-xl bg-[#0d121c] border border-slate-800 text-white font-medium focus:outline-none focus:border-[#38bdf8] cursor-pointer"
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
      </div>

      {/* Top KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
        {/* 1. Posting Success Rate */}
        <div className="hw-surface p-5 rounded-2xl space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
              Success Rate
            </span>
            <span className="text-[10px] px-2 py-0.5 rounded-full font-mono bg-emerald-500/10 text-emerald-400 border border-emerald-500/25">
              Posting
            </span>
          </div>
          <div className="text-3xl font-extrabold text-emerald-400 tabular-nums">
            {postingSummary.successRate}%
          </div>
          <p className="text-[11px] text-slate-400">
            <span className="text-white font-semibold">{postingSummary.publishedCount}</span> sent ·{" "}
            <span className={totalFailedGroup > 0 ? "text-rose-400 font-semibold" : "text-slate-400"}>
              {totalFailedGroup} failed
            </span>{" "}
            ({postingSummary.failRate}%)
          </p>
        </div>

        {/* 2. Queue & Pipeline */}
        <div className="hw-surface p-5 rounded-2xl space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
              Total Posts
            </span>
            <span className="text-[10px] px-2 py-0.5 rounded-full font-mono bg-sky-500/10 text-[#38bdf8] border border-sky-500/25">
              Volume
            </span>
          </div>
          <div className="text-3xl font-extrabold text-white tabular-nums">
            {postingSummary.totalPosts.toLocaleString()}
          </div>
          <p className="text-[11px] text-slate-400">
            {postingSummary.scheduledCount} scheduled · {postingSummary.draftCount} drafts
          </p>
        </div>

        {/* 3. Channel Member States */}
        <div className="hw-surface p-5 rounded-2xl space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
              Member States
            </span>
            <span className="text-[10px] px-2 py-0.5 rounded-full font-mono bg-indigo-500/10 text-indigo-300 border border-indigo-500/25">
              Subscribers
            </span>
          </div>
          <div className="text-3xl font-extrabold text-white tabular-nums">
            {memberSummary.totalCurrentMembers.toLocaleString()}
          </div>
          <p className="text-[11px] text-slate-400">
            <span className="text-emerald-400">+{memberSummary.observedJoins}</span> /{" "}
            <span className="text-rose-400">-{memberSummary.observedLeaves}</span>{" "}
            (Net {memberSummary.netObservedDelta >= 0 ? "+" : ""}
            {memberSummary.netObservedDelta})
          </p>
        </div>

        {/* 4. CTP / CTR */}
        <div className="hw-surface p-5 rounded-2xl space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
              CTP / Button Clicks
            </span>
            <span className="text-[10px] px-2 py-0.5 rounded-full font-mono bg-purple-500/10 text-purple-300 border border-purple-500/25">
              CTR {engagementSummary.avgCtrPercent}%
            </span>
          </div>
          <div className="text-3xl font-extrabold text-[#38bdf8] tabular-nums">
            {engagementSummary.totalClicks.toLocaleString()}
          </div>
          <p className="text-[11px] text-slate-400">
            {engagementSummary.uniqueClicks.toLocaleString()} unique clicks across{" "}
            {engagementSummary.trackedPostsCount} tracked post(s)
          </p>
        </div>

        {/* 5. Post Engagement */}
        <div className="hw-surface p-5 rounded-2xl space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
              Post Engagement
            </span>
            <span className="text-[10px] px-2 py-0.5 rounded-full font-mono bg-amber-500/10 text-amber-300 border border-amber-500/25">
              {engagementSummary.avgEngagementRatePercent}% Rate
            </span>
          </div>
          <div className="text-3xl font-extrabold text-amber-300 tabular-nums">
            {engagementSummary.totalEngagements.toLocaleString()}
          </div>
          <p className="text-[11px] text-slate-400">
            {engagementSummary.totalReactions.toLocaleString()} reactions +{" "}
            {engagementSummary.uniqueClicks.toLocaleString()} clicks
          </p>
        </div>
      </div>

      {/* ============================================================ */}
      {/* SECTION 1: POSTING REPORTS (SUCCESS / FAIL RATES)            */}
      {/* ============================================================ */}
      {(activeTab === "all" || activeTab === "posting") && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Daily Posting Outcomes Chart */}
            <div className="lg:col-span-2 hw-surface p-5 sm:p-6 rounded-2xl space-y-4">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div>
                  <h2 className="text-sm font-bold text-white flex items-center gap-2">
                    <span>🚀</span>
                    <span>Posting Outcomes Report (Success vs Fail)</span>
                  </h2>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Daily channel post dispatches and link click volume
                  </p>
                </div>
                {loading && (
                  <span className="text-[11px] text-[#38bdf8] font-mono">Refreshing…</span>
                )}
              </div>

              <div className="overflow-x-auto">
                <div className="min-w-[460px] flex items-end gap-2 h-44 pt-6 border-b border-slate-800 pb-2 px-2 bg-[#0b0f19]/40 rounded-xl">
                  {report.postingTrend.map((d) => {
                    const maxVal = Math.max(
                      1,
                      ...report.postingTrend.map((x) => Math.max(x.published, x.failed))
                    );
                    const pubH = Math.round((d.published / maxVal) * 112);
                    const failH = Math.round((d.failed / maxVal) * 112);
                    return (
                      <div
                        key={d.date}
                        className="flex-1 flex flex-col items-center gap-1 h-full justify-end group"
                      >
                        <div className="text-[9px] font-mono text-slate-400 opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap">
                          {d.published}✓ / {d.failed}✕
                        </div>
                        <div className="w-full flex items-end justify-center gap-1">
                          <div
                            style={{ height: `${Math.max(4, pubH)}px` }}
                            className="w-1/2 bg-emerald-500/85 hover:bg-emerald-400 rounded-t-sm transition-all"
                            title={`${d.date}: ${d.published} published`}
                          />
                          <div
                            style={{ height: `${Math.max(d.failed > 0 ? 6 : 2, failH)}px` }}
                            className={`w-1/2 rounded-t-sm transition-all ${
                              d.failed > 0 ? "bg-rose-500/85 hover:bg-rose-400" : "bg-slate-800/60"
                            }`}
                            title={`${d.date}: ${d.failed} failed/partial`}
                          />
                        </div>
                        <span className="text-[9px] text-slate-400 font-mono whitespace-nowrap">
                          {d.date.slice(5)}
                        </span>
                      </div>
                    );
                  })}
                </div>
                <div className="flex items-center justify-center gap-6 pt-3 text-[11px] text-slate-400">
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" /> Published
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-rose-500" /> Failed / Partial / Unknown
                  </span>
                </div>
              </div>
            </div>

            {/* Post Type Breakdown */}
            <div className="hw-surface p-5 sm:p-6 rounded-2xl space-y-4">
              <div>
                <h2 className="text-sm font-bold text-white flex items-center gap-2">
                  <span>📦</span>
                  <span>Success Rate by Post Type</span>
                </h2>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Delivery reliability across formats
                </p>
              </div>

              {report.byPostType.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500 border border-dashed border-slate-800 rounded-xl">
                  No posts in this date range.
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

          {/* Recent Delivery Failures */}
          {report.recentFailures.length > 0 && (
            <div className="hw-surface rounded-2xl overflow-hidden border border-rose-500/20">
              <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between bg-rose-950/15">
                <div>
                  <h3 className="text-sm font-bold text-rose-300 flex items-center gap-2">
                    <span>⚠️</span>
                    <span>Failed / Partial Post Delivery Log</span>
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Exact Telegram API errors returned when publishing failed
                  </p>
                </div>
                <span className="text-xs font-mono text-rose-300">
                  {report.recentFailures.length} issue(s)
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="bg-[#0b0f19] text-slate-400 font-mono text-[10px] uppercase border-b border-slate-800">
                      <th className="py-2.5 px-4">Channel & Bot</th>
                      <th className="py-2.5 px-4">Post</th>
                      <th className="py-2.5 px-4">Status</th>
                      <th className="py-2.5 px-4">Error Detail</th>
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
                          <span className="text-[10px] font-mono text-sky-400 mr-1.5">
                            [{f.postType}]
                          </span>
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
      {/* SECTION 2: MEMBER STATES & CHANNEL HEALTH TABLE              */}
      {/* ============================================================ */}
      {(activeTab === "all" || activeTab === "members") && (
        <div className="space-y-4">
          <div className="hw-surface rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-white flex items-center gap-2">
                  <span>👥</span>
                  <span>Channel Member States & Channel Summary</span>
                </h2>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Current Telegram subscriber counts (via Bot API) plus observed joins, leaves, and channel posting rates.
                </p>
              </div>
              <span className="text-[11px] font-mono text-slate-400">
                {memberSummary.channelsWithMemberCount}/{memberSummary.totalChannels} channels synced
              </span>
            </div>

            {report.byChannel.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-500">
                No channels configured for the selected bot scope.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="bg-[#0b0f19] text-slate-400 font-mono text-[10px] uppercase border-b border-slate-800">
                      <th className="py-3 px-4">Channel</th>
                      <th className="py-3 px-4">Members</th>
                      <th className="py-3 px-4">Joins / Leaves</th>
                      <th className="py-3 px-4">Net Growth</th>
                      <th className="py-3 px-4">Posts (OK / Fail)</th>
                      <th className="py-3 px-4">Success Rate</th>
                      <th className="py-3 px-4">Clicks / CTR</th>
                      <th className="py-3 px-4">Reactions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80">
                    {report.byChannel.map((ch) => (
                      <tr key={ch.channelId} className="hover:bg-[#141b2d]/50 transition">
                        <td className="py-3 px-4">
                          <div className="font-semibold text-white">{ch.channelName}</div>
                          <div className="text-[10px] text-slate-400 font-mono">
                            {ch.telegramChatId} · {ch.botName}
                          </div>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          {ch.memberCount !== null ? (
                            <div>
                              <span className="font-bold text-white text-sm tabular-nums">
                                {ch.memberCount.toLocaleString()}
                              </span>
                              {ch.memberCountUpdatedAt && (
                                <span className="block text-[10px] text-slate-500">
                                  {new Date(ch.memberCountUpdatedAt).toLocaleDateString()}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-500 italic">Click Sync</span>
                          )}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap font-mono">
                          <span className="text-emerald-400">+{ch.joined}</span>
                          <span className="text-slate-600 mx-1">/</span>
                          <span className="text-rose-400">-{ch.left}</span>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap font-mono font-bold">
                          <span
                            className={
                              ch.netDelta > 0
                                ? "text-emerald-400"
                                : ch.netDelta < 0
                                ? "text-rose-400"
                                : "text-slate-400"
                            }
                          >
                            {ch.netDelta >= 0 ? `+${ch.netDelta}` : ch.netDelta}
                          </span>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap font-mono">
                          <span className="text-emerald-400">{ch.published}</span>
                          <span className="text-slate-600 mx-1">/</span>
                          <span className={ch.failed > 0 ? "text-rose-400" : "text-slate-400"}>
                            {ch.failed}
                          </span>
                          {ch.scheduled > 0 && (
                            <span className="text-[10px] text-sky-400 ml-1.5">
                              ({ch.scheduled} sched)
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap font-mono font-semibold">
                          {ch.published + ch.failed > 0 ? (
                            <span className="text-emerald-400">{ch.successRate}%</span>
                          ) : (
                            <span className="text-slate-500">—</span>
                          )}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap font-mono">
                          <span className="text-[#38bdf8] font-semibold">
                            {ch.totalClicks}
                          </span>
                          {ch.avgCtr !== null && (
                            <span className="text-[10px] text-slate-400 ml-1">
                              ({ch.avgCtr}%)
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap font-mono text-amber-300">
                          {ch.totalReactions}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Observed Joins vs Leaves Chart */}
          <div className="hw-surface p-5 sm:p-6 rounded-2xl space-y-4">
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <span>📈</span>
                <span>Member Joins vs Leaves Timeline</span>
              </h3>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Live Telegram `chat_member` updates observed across scoped channels
              </p>
            </div>
            <div className="overflow-x-auto">
              <div className="min-w-[460px] flex items-end gap-2 h-40 pt-6 border-b border-slate-800 pb-2 px-2 bg-[#0b0f19]/40 rounded-xl">
                {memberSummary.memberTrend.map((d) => {
                  const maxVal = Math.max(
                    1,
                    ...memberSummary.memberTrend.map((x) => Math.max(x.joins, x.leaves))
                  );
                  const joinH = Math.round((d.joins / maxVal) * 100);
                  const leaveH = Math.round((d.leaves / maxVal) * 100);
                  return (
                    <div
                      key={d.date}
                      className="flex-1 flex flex-col items-center gap-1 h-full justify-end group"
                    >
                      <div className="text-[9px] font-mono text-slate-400 opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap">
                        +{d.joins} / -{d.leaves}
                      </div>
                      <div className="w-full flex items-end justify-center gap-1">
                        <div
                          style={{ height: `${Math.max(3, joinH)}px` }}
                          className="w-1/2 bg-emerald-500/85 rounded-t-sm"
                          title={`${d.date}: +${d.joins} joins`}
                        />
                        <div
                          style={{ height: `${Math.max(3, leaveH)}px` }}
                          className="w-1/2 bg-rose-500/85 rounded-t-sm"
                          title={`${d.date}: -${d.leaves} leaves`}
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
        </div>
      )}

      {/* ============================================================ */}
      {/* SECTION 3: CTP PER POST & POST ENGAGEMENT                    */}
      {/* ============================================================ */}
      {(activeTab === "all" || activeTab === "engagement") && (
        <div className="space-y-4">
          {/* Methodology Note */}
          <div className="p-4 rounded-xl bg-[#0b0f19] border border-slate-800/80 text-[11px] text-slate-400 flex flex-col md:flex-row md:items-center justify-between gap-2">
            <div>
              <strong className="text-slate-200">How CTP/CTR & Engagement Work:</strong>{" "}
              Button clicks are tracked automatically via <code className="text-[#38bdf8]">/r/&lt;code&gt;</code> redirects on inline URL buttons. Telegram channel emoji reactions are synced via <code className="text-[#38bdf8]">message_reaction_count</code> updates.
            </div>
            <span className="text-slate-500 italic whitespace-nowrap">
              Note: Telegram Bot API does not expose channel post view counts (optional manual entry supported).
            </span>
          </div>

          {/* Per-Post Filter & Table */}
          <div className="hw-surface rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-white/[0.08] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-white flex items-center gap-2">
                  <span>⚡</span>
                  <span>Per-Post CTP (Clicks / CTR) & Engagement Breakdown</span>
                </h2>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Showing {report.posts.length} channel post(s)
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
                  <option value="PARTIAL" className="bg-[#0f1420]">Partial</option>
                  <option value="SCHEDULED" className="bg-[#0f1420]">Scheduled</option>
                  <option value="DRAFT" className="bg-[#0f1420]">Draft</option>
                </select>
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as any)}
                  className="text-xs py-1.5 px-3 rounded-xl bg-[#0d121c] border border-slate-800 text-white focus:outline-none focus:border-[#38bdf8] cursor-pointer"
                >
                  <option value="recent" className="bg-[#0f1420]">Sort: Most Recent</option>
                  <option value="clicks" className="bg-[#0f1420]">Sort: Most Clicks</option>
                  <option value="ctr" className="bg-[#0f1420]">Sort: Highest CTR %</option>
                  <option value="reactions" className="bg-[#0f1420]">Sort: Most Reactions</option>
                  <option value="engagement" className="bg-[#0f1420]">Sort: Top Engagement</option>
                </select>
              </div>
            </div>

            {report.posts.length === 0 ? (
              <div className="py-14 text-center space-y-2">
                <span className="text-3xl block">📊</span>
                <p className="text-sm font-semibold text-white">No channel posts match these filters</p>
                <p className="text-xs text-slate-400">
                  Publish a post from Channel Posts to see live CTR, reactions, and engagement here.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="bg-[#0b0f19] text-slate-400 font-mono text-[10px] uppercase border-b border-slate-800">
                      <th className="py-3 px-4">Post & Channel</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4">Reach / Views</th>
                      <th className="py-3 px-4">CTP (Clicks)</th>
                      <th className="py-3 px-4">CTR %</th>
                      <th className="py-3 px-4">Reactions</th>
                      <th className="py-3 px-4">Engagement</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80">
                    {report.posts.map((p) => (
                      <tr key={p.id} className="hover:bg-[#141b2d]/50 transition align-top">
                        {/* Post & Channel */}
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
                            {p.telegramMessageId ? ` · Msg #${p.telegramMessageId}` : ""}
                          </div>
                        </td>

                        {/* Status */}
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <StatusBadge status={p.status} />
                          {p.lastError && (
                            <p className="text-[10px] text-rose-400 mt-1 max-w-[150px] line-clamp-2" title={p.lastError}>
                              {p.lastError}
                            </p>
                          )}
                        </td>

                        {/* Reach / Optional Views */}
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
                                  setEditingViewsVal(p.viewsCount !== null ? String(p.viewsCount) : "");
                                }}
                                className="text-[10px] text-slate-400 hover:text-[#38bdf8] mt-1 cursor-pointer"
                              >
                                {p.viewsCount !== null ? `👁️ ${p.viewsCount.toLocaleString()} (Edit)` : "+ Set views"}
                              </button>
                            )
                          )}
                        </td>

                        {/* CTP / Button Clicks */}
                        <td className="py-3.5 px-4 min-w-[150px]">
                          {p.hasTrackedButtons ? (
                            <div className="space-y-1">
                              <div className="font-mono">
                                <span className="text-[#38bdf8] font-bold text-sm">
                                  {p.clicksCount}
                                </span>
                                <span className="text-[10px] text-slate-400 ml-1">
                                  ({p.uniqueClicksCount} uniq)
                                </span>
                              </div>
                              <div className="space-y-0.5">
                                {p.buttonLinks.map((bl) => (
                                  <div
                                    key={bl.id}
                                    className="text-[10px] text-slate-400 flex items-center justify-between gap-2 bg-[#0b0f19] px-1.5 py-0.5 rounded border border-slate-800/80"
                                    title={bl.targetUrl}
                                  >
                                    <span className="truncate max-w-[100px]">{bl.label}</span>
                                    <span className="font-mono text-slate-200">{bl.clicksCount}</span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          ) : (
                            <span className="text-slate-500 text-[11px]">No tracked buttons</span>
                          )}
                        </td>

                        {/* CTR % */}
                        <td className="py-3.5 px-4 whitespace-nowrap font-mono font-bold">
                          {p.ctrPercent !== null ? (
                            <span className="text-purple-300">{p.ctrPercent}%</span>
                          ) : (
                            <span className="text-slate-500">—</span>
                          )}
                        </td>

                        {/* Reactions */}
                        <td className="py-3.5 px-4 min-w-[130px]">
                          {p.reactionsTotal > 0 ? (
                            <div className="space-y-1">
                              <span className="font-mono font-bold text-amber-300">
                                {p.reactionsTotal}
                              </span>
                              <div className="flex flex-wrap gap-1">
                                {p.reactionCounts.slice(0, 5).map((r, idx) => (
                                  <span
                                    key={idx}
                                    className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[10px] bg-white/[0.05] border border-white/[0.08] text-slate-200"
                                  >
                                    <span>{r.emoji}</span>
                                    <span className="font-mono">{r.count}</span>
                                  </span>
                                ))}
                              </div>
                            </div>
                          ) : (
                            <span className="text-slate-500 font-mono">0</span>
                          )}
                        </td>

                        {/* Engagement */}
                        <td className="py-3.5 px-4 whitespace-nowrap font-mono">
                          <div className="font-bold text-white">
                            {p.engagementCount}
                          </div>
                          {p.engagementRatePercent !== null && (
                            <div className="text-[10px] text-emerald-400">
                              {p.engagementRatePercent}% rate
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
