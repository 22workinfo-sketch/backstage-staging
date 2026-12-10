"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import WorkspaceUserGuide from "./WorkspaceUserGuide";
import type {
  WorkspaceSettingsDTO,
  WorkspaceDiagnosticsDTO,
} from "@/lib/workspace-service";

export interface WorkspaceBotSummary {
  id: string;
  name: string;
  username: string;
  isActive: boolean;
  connectionStatus: string;
  supportInboxEnabled: boolean;
  channelsCount: number;
  postsCount: number;
}

export interface WorkspaceTelegramLinkState {
  linked: boolean;
  telegramUserId: string | null;
  telegramUsername: string | null;
  activeCode: string | null;
  expiresAt: string | null;
}

interface WorkspaceSettingsClientProps {
  currentUser: {
    id: string;
    email: string;
    role: string;
  };
  canEditWorkspace: boolean;
  initialSettings: WorkspaceSettingsDTO;
  initialDiagnostics: WorkspaceDiagnosticsDTO;
  initialBots: WorkspaceBotSummary[];
  initialTelegramLink: WorkspaceTelegramLinkState;
  initialTab?: SettingsTab;
}

export type SettingsTab = "general" | "account" | "bots" | "health" | "guide";

const TIMEZONE_OPTIONS = [
  { value: "Asia/Yangon", label: "Asia/Yangon (MMT, UTC+6:30)" },
  { value: "Asia/Bangkok", label: "Asia/Bangkok (ICT, UTC+7:00)" },
  { value: "Asia/Singapore", label: "Asia/Singapore (SGT, UTC+8:00)" },
  { value: "Asia/Tokyo", label: "Asia/Tokyo (JST, UTC+9:00)" },
  { value: "UTC", label: "UTC (Coordinated Universal Time)" },
  { value: "Europe/London", label: "Europe/London (GMT/BST)" },
  { value: "America/New_York", label: "America/New_York (EST/EDT)" },
];

export default function WorkspaceSettingsClient({
  currentUser,
  canEditWorkspace,
  initialSettings,
  initialDiagnostics,
  initialBots,
  initialTelegramLink,
  initialTab = "general",
}: WorkspaceSettingsClientProps) {
  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  // General & Defaults state
  const [workspaceName, setWorkspaceName] = useState(initialSettings.workspaceName);
  const [publicAppUrl, setPublicAppUrl] = useState(initialSettings.publicAppUrl || "");
  const [defaultTimezone, setDefaultTimezone] = useState(initialSettings.defaultTimezone);
  const [defaultTrackClicks, setDefaultTrackClicks] = useState(
    initialSettings.defaultTrackClicks
  );
  const [activityRetentionDays, setActivityRetentionDays] = useState(
    String(initialSettings.activityRetentionDays)
  );
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsFeedback, setSettingsFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Account & Password state
  const [oldPassword, setOldPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [changingPassword, setChangingPassword] = useState(false);
  const [passwordFeedback, setPasswordFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Telegram Link state
  const [telegramLink, setTelegramLink] =
    useState<WorkspaceTelegramLinkState>(initialTelegramLink);
  const [generatingCode, setGeneratingCode] = useState(false);
  const [linkFeedback, setLinkFeedback] = useState<string | null>(null);

  // Bots state
  const [bots, setBots] = useState<WorkspaceBotSummary[]>(initialBots);
  const [togglingBotId, setTogglingBotId] = useState<string | null>(null);
  const [botsFeedback, setBotsFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Diagnostics state
  const [diagnostics, setDiagnostics] =
    useState<WorkspaceDiagnosticsDTO>(initialDiagnostics);
  const [refreshingHealth, setRefreshingHealth] = useState(false);

  async function handleSaveGeneralSettings(e: React.FormEvent) {
    e.preventDefault();
    if (!canEditWorkspace) return;
    setSavingSettings(true);
    setSettingsFeedback(null);

    try {
      const res = await fetch("/api/workspace/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceName,
          publicAppUrl: publicAppUrl.trim() || null,
          defaultTimezone,
          defaultTrackClicks,
          activityRetentionDays: Number(activityRetentionDays),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to save workspace settings.");
      }

      setWorkspaceName(data.settings.workspaceName);
      setPublicAppUrl(data.settings.publicAppUrl || "");
      setDefaultTimezone(data.settings.defaultTimezone);
      setDefaultTrackClicks(data.settings.defaultTrackClicks);
      setActivityRetentionDays(String(data.settings.activityRetentionDays));
      setSettingsFeedback({
        type: "success",
        text: "Workspace settings saved successfully.",
      });
    } catch (err: any) {
      setSettingsFeedback({
        type: "error",
        text: err?.message || "Failed to save workspace settings.",
      });
    } finally {
      setSavingSettings(false);
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setPasswordFeedback(null);

    if (newPassword.length < 8) {
      setPasswordFeedback({
        type: "error",
        text: "New password must be at least 8 characters long.",
      });
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordFeedback({
        type: "error",
        text: "New password and confirmation do not match.",
      });
      return;
    }

    setChangingPassword(true);
    try {
      const res = await fetch("/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ oldPassword, newPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to change password.");
      }
      setOldPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordFeedback({
        type: "success",
        text: data.message || "Password updated successfully.",
      });
    } catch (err: any) {
      setPasswordFeedback({
        type: "error",
        text: err?.message || "Failed to change password.",
      });
    } finally {
      setChangingPassword(false);
    }
  }

  async function handleGenerateTelegramLinkCode() {
    setGeneratingCode(true);
    setLinkFeedback(null);
    try {
      const res = await fetch("/api/staff/telegram-link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to generate link code.");
      }
      setTelegramLink((prev) => ({
        ...prev,
        activeCode: data.code,
        expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
      }));
      setLinkFeedback(data.instruction || `Send /link ${data.code} to your bot.`);
    } catch (err: any) {
      setLinkFeedback(err?.message || "Failed to generate link code.");
    } finally {
      setGeneratingCode(false);
    }
  }

  async function handleToggleBotActive(bot: WorkspaceBotSummary) {
    if (!canEditWorkspace) return;
    setTogglingBotId(bot.id);
    setBotsFeedback(null);
    try {
      const res = await fetch(`/api/bots/${bot.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !bot.isActive }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to update bot status.");
      }
      setBots((prev) =>
        prev.map((item) =>
          item.id === bot.id ? { ...item, isActive: !bot.isActive } : item
        )
      );
      setBotsFeedback({
        type: "success",
        text: `${bot.name} is now ${!bot.isActive ? "Active" : "Paused"}.`,
      });
    } catch (err: any) {
      setBotsFeedback({
        type: "error",
        text: err?.message || "Failed to update bot status.",
      });
    } finally {
      setTogglingBotId(null);
    }
  }

  async function handleRefreshHealth() {
    setRefreshingHealth(true);
    try {
      const res = await fetch("/api/workspace/settings", { cache: "no-store" });
      const data = await res.json();
      if (res.ok && data.diagnostics) {
        setDiagnostics(data.diagnostics);
      }
    } finally {
      setRefreshingHealth(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text)]">
            Workspace Settings
          </h1>
          <p className="text-sm text-[var(--muted)] mt-1">
            Configure workspace defaults, account security, bot controls, and live system health.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="botdesk-badge blue">{currentUser.role}</span>
          <span
            className={`botdesk-badge ${
              diagnostics.database.status === "connected" ? "healthy" : "error"
            }`}
          >
            DB {diagnostics.database.status === "connected" ? "Connected" : "Error"}
            {diagnostics.database.latencyMs !== null
              ? ` (${diagnostics.database.latencyMs}ms)`
              : ""}
          </span>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-[var(--border)] pb-3">
        {(
          [
            { id: "general", label: "General & Defaults" },
            { id: "account", label: "Account & Security" },
            { id: "bots", label: `Bots & Controls (${bots.length})` },
            { id: "health", label: "System Health & Audit" },
            { id: "guide", label: "📖 User Guide" },
          ] as Array<{ id: SettingsTab; label: string }>
        ).map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all border ${
                active
                  ? "bg-sky-500/15 text-sky-300 border-sky-500/40 shadow-sm"
                  : "bg-[var(--surface-2)]/60 text-[var(--muted)] border-[var(--border)] hover:text-[var(--text)] hover:border-slate-600"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: General & Publishing Defaults */}
      {activeTab === "general" && (
        <form onSubmit={handleSaveGeneralSettings} className="hw-surface rounded-2xl overflow-hidden">
          <div className="card-header">
            <div>
              <h2 className="text-base font-bold text-[var(--text)]">
                General & Publishing Defaults
              </h2>
              <p className="text-xs text-[var(--muted)] mt-0.5">
                Workspace-wide defaults applied to Channel Posts, CTR link tracking, and reporting.
              </p>
            </div>
            {!canEditWorkspace && (
              <span className="botdesk-badge">Read-Only ({currentUser.role})</span>
            )}
          </div>

          <div className="card-body space-y-5 text-sm">
            {settingsFeedback && (
              <div
                className={`px-4 py-3 rounded-xl border text-xs font-medium ${
                  settingsFeedback.type === "success"
                    ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
                    : "bg-rose-500/10 border-rose-500/30 text-rose-300"
                }`}
              >
                {settingsFeedback.text}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div>
                <label className="block text-xs font-semibold text-[var(--muted)] uppercase tracking-wider mb-1.5">
                  Workspace Name
                </label>
                <input
                  type="text"
                  value={workspaceName}
                  onChange={(e) => setWorkspaceName(e.target.value)}
                  disabled={!canEditWorkspace || savingSettings}
                  maxLength={64}
                  placeholder="Botdesk Workspace"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-[var(--text)] text-sm focus:outline-none focus:border-sky-500 disabled:opacity-60"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--muted)] uppercase tracking-wider mb-1.5">
                  Default Timezone
                </label>
                <select
                  value={defaultTimezone}
                  onChange={(e) => setDefaultTimezone(e.target.value)}
                  disabled={!canEditWorkspace || savingSettings}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-[var(--text)] text-sm focus:outline-none focus:border-sky-500 disabled:opacity-60"
                >
                  {TIMEZONE_OPTIONS.map((tz) => (
                    <option key={tz.value} value={tz.value}>
                      {tz.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--muted)] uppercase tracking-wider mb-1.5">
                  Public Tracking Base URL (HTTPS)
                </label>
                <input
                  type="url"
                  value={publicAppUrl}
                  onChange={(e) => setPublicAppUrl(e.target.value)}
                  disabled={!canEditWorkspace || savingSettings}
                  placeholder="https://botdek.io"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-[var(--text)] text-sm font-mono focus:outline-none focus:border-sky-500 disabled:opacity-60"
                />
                <p className="text-[11px] text-[var(--muted)] mt-1">
                  Used for <code className="font-mono">/r/[code]</code> button click tracking on scheduled &amp; background posts.
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--muted)] uppercase tracking-wider mb-1.5">
                  Activity &amp; Analytics Retention (Days)
                </label>
                <input
                  type="number"
                  min={7}
                  max={3650}
                  value={activityRetentionDays}
                  onChange={(e) => setActivityRetentionDays(e.target.value)}
                  disabled={!canEditWorkspace || savingSettings}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-[var(--text)] text-sm focus:outline-none focus:border-sky-500 disabled:opacity-60"
                />
                <p className="text-[11px] text-[var(--muted)] mt-1">
                  Allowed range: 7 to 3650 days.
                </p>
              </div>
            </div>

            <div className="pt-2 border-t border-[var(--border)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={defaultTrackClicks}
                  onChange={(e) => setDefaultTrackClicks(e.target.checked)}
                  disabled={!canEditWorkspace || savingSettings}
                  className="mt-1 h-4 w-4 rounded border-slate-600 bg-slate-800 text-sky-500 focus:ring-sky-500"
                />
                <div>
                  <span className="block text-sm font-semibold text-[var(--text)]">
                    Enable Post Button Click Tracking (CTR) by Default
                  </span>
                  <span className="block text-xs text-[var(--muted)]">
                    Automatically wrap HTTPS inline URL buttons on newly composed posts when a public HTTPS domain is active.
                  </span>
                </div>
              </label>

              {canEditWorkspace && (
                <button
                  type="submit"
                  disabled={savingSettings}
                  className="px-5 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-xs sm:text-sm transition-colors disabled:opacity-50 shrink-0"
                >
                  {savingSettings ? "Saving..." : "Save Workspace Settings"}
                </button>
              )}
            </div>
          </div>
        </form>
      )}

      {/* TAB 2: Account & Security */}
      {activeTab === "account" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Change Password */}
          <form onSubmit={handleChangePassword} className="hw-surface rounded-2xl overflow-hidden">
            <div className="card-header">
              <div>
                <h2 className="text-base font-bold text-[var(--text)]">
                  Account &amp; Password
                </h2>
                <p className="text-xs text-[var(--muted)] mt-0.5">
                  Signed in as <span className="text-[var(--text)] font-medium">{currentUser.email}</span>
                </p>
              </div>
              <span className="botdesk-badge blue">{currentUser.role}</span>
            </div>

            <div className="card-body space-y-4 text-sm">
              {passwordFeedback && (
                <div
                  className={`px-4 py-3 rounded-xl border text-xs font-medium ${
                    passwordFeedback.type === "success"
                      ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
                      : "bg-rose-500/10 border-rose-500/30 text-rose-300"
                  }`}
                >
                  {passwordFeedback.text}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-[var(--muted)] uppercase tracking-wider mb-1.5">
                  Current Password
                </label>
                <input
                  type="password"
                  value={oldPassword}
                  onChange={(e) => setOldPassword(e.target.value)}
                  required
                  autoComplete="current-password"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-[var(--text)] text-sm focus:outline-none focus:border-sky-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--muted)] uppercase tracking-wider mb-1.5">
                  New Password (min 8 characters)
                </label>
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required
                  minLength={8}
                  autoComplete="new-password"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-[var(--text)] text-sm focus:outline-none focus:border-sky-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--muted)] uppercase tracking-wider mb-1.5">
                  Confirm New Password
                </label>
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                  minLength={8}
                  autoComplete="new-password"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-[var(--text)] text-sm focus:outline-none focus:border-sky-500"
                />
              </div>

              <button
                type="submit"
                disabled={changingPassword}
                className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-xs sm:text-sm transition-colors disabled:opacity-50"
              >
                {changingPassword ? "Updating..." : "Update Password"}
              </button>
            </div>
          </form>

          {/* Telegram Account Linking */}
          <div className="hw-surface rounded-2xl overflow-hidden">
            <div className="card-header">
              <div>
                <h2 className="text-base font-bold text-[var(--text)]">
                  Telegram Staff Link
                </h2>
                <p className="text-xs text-[var(--muted)] mt-0.5">
                  Link your Telegram account to forward media directly into Channel Posts.
                </p>
              </div>
              <span className={`botdesk-badge ${telegramLink.linked ? "healthy" : ""}`}>
                {telegramLink.linked ? "Linked" : "Not Linked"}
              </span>
            </div>

            <div className="card-body space-y-4 text-sm">
              {telegramLink.linked ? (
                <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/25 space-y-1">
                  <div className="text-xs font-semibold text-emerald-300">
                    Telegram Account Connected
                  </div>
                  <div className="text-xs text-[var(--muted)]">
                    Username:{" "}
                    <span className="text-[var(--text)] font-mono">
                      {telegramLink.telegramUsername
                        ? `@${telegramLink.telegramUsername}`
                        : "N/A"}
                    </span>{" "}
                    &middot; ID:{" "}
                    <span className="text-[var(--text)] font-mono">
                      {telegramLink.telegramUserId}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="p-4 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--muted)]">
                  Your BackStage account is not linked to a Telegram user yet. Generate a one-time code below and send it to any connected bot.
                </div>
              )}

              {telegramLink.activeCode && (
                <div className="p-4 rounded-xl bg-sky-500/10 border border-sky-500/30 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-[11px] uppercase tracking-wider text-sky-300 font-semibold">
                      Send in Telegram
                    </div>
                    <code className="text-base font-mono font-bold text-[var(--text)]">
                      /link {telegramLink.activeCode}
                    </code>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(`/link ${telegramLink.activeCode}`);
                      setLinkFeedback("Copied /link command to clipboard.");
                    }}
                    className="px-3 py-1.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 text-sky-200 text-xs font-semibold border border-sky-500/40"
                  >
                    Copy
                  </button>
                </div>
              )}

              {linkFeedback && (
                <p className="text-xs text-sky-300">{linkFeedback}</p>
              )}

              <button
                type="button"
                onClick={handleGenerateTelegramLinkCode}
                disabled={generatingCode}
                className="px-4 py-2.5 rounded-xl bg-[var(--surface-2)] hover:bg-slate-800 border border-[var(--border)] text-[var(--text)] text-xs sm:text-sm font-semibold transition-colors disabled:opacity-50"
              >
                {generatingCode
                  ? "Generating..."
                  : telegramLink.linked
                  ? "Re-link Telegram Account"
                  : "Generate /link Verification Code"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: Bots & Quick Controls */}
      {activeTab === "bots" && (
        <div className="hw-surface rounded-2xl overflow-hidden">
          <div className="card-header">
            <div>
              <h2 className="text-base font-bold text-[var(--text)]">
                Registered Bots &amp; Quick Controls
              </h2>
              <p className="text-xs text-[var(--muted)] mt-0.5">
                Enable or pause bots and jump directly to bot configuration, channels, or posts.
              </p>
            </div>
            <Link
              href="/bots"
              className="px-3 py-1.5 rounded-lg bg-[var(--surface-2)] border border-[var(--border)] text-xs font-semibold text-[var(--text)] hover:border-sky-500/50"
            >
              Manage Bots
            </Link>
          </div>

          <div className="card-body space-y-4">
            {botsFeedback && (
              <div
                className={`px-4 py-3 rounded-xl border text-xs font-medium ${
                  botsFeedback.type === "success"
                    ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
                    : "bg-rose-500/10 border-rose-500/30 text-rose-300"
                }`}
              >
                {botsFeedback.text}
              </div>
            )}

            {bots.length === 0 ? (
              <div className="py-8 text-center text-sm text-[var(--muted)]">
                No bots assigned to your account yet.
              </div>
            ) : (
              <div className="divide-y divide-[var(--border)]">
                {bots.map((bot) => (
                  <div
                    key={bot.id}
                    className="py-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-[var(--text)]">
                          {bot.name}
                        </span>
                        <span className="text-xs font-mono text-[var(--muted)]">
                          @{bot.username}
                        </span>
                        <span
                          className={`botdesk-badge ${
                            bot.connectionStatus === "CONNECTED"
                              ? "healthy"
                              : bot.connectionStatus === "ERROR"
                              ? "error"
                              : ""
                          }`}
                        >
                          {bot.connectionStatus}
                        </span>
                        {bot.supportInboxEnabled && (
                          <span className="botdesk-badge blue">Support Inbox On</span>
                        )}
                      </div>
                      <div className="text-xs text-[var(--muted)]">
                        {bot.channelsCount} channel(s) &middot; {bot.postsCount} post(s)
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/bots/${bot.id}`}
                        className="px-3 py-1.5 rounded-lg bg-[var(--surface-2)] border border-[var(--border)] text-xs font-medium text-[var(--text)] hover:border-sky-500/50"
                      >
                        Bot Settings
                      </Link>
                      <Link
                        href="/channels"
                        className="px-3 py-1.5 rounded-lg bg-[var(--surface-2)] border border-[var(--border)] text-xs font-medium text-[var(--text)] hover:border-sky-500/50"
                      >
                        Channels
                      </Link>
                      <Link
                        href="/posts"
                        className="px-3 py-1.5 rounded-lg bg-[var(--surface-2)] border border-[var(--border)] text-xs font-medium text-[var(--text)] hover:border-sky-500/50"
                      >
                        Posts
                      </Link>
                      {canEditWorkspace && (
                        <button
                          type="button"
                          onClick={() => handleToggleBotActive(bot)}
                          disabled={togglingBotId === bot.id}
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                            bot.isActive
                              ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/25"
                              : "bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700"
                          }`}
                        >
                          {togglingBotId === bot.id
                            ? "Updating..."
                            : bot.isActive
                            ? "Active"
                            : "Paused"}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: Live System Health & Audit */}
      {activeTab === "health" && (
        <div className="space-y-6">
          <div className="hw-surface rounded-2xl overflow-hidden">
            <div className="card-header">
              <div>
                <h2 className="text-base font-bold text-[var(--text)]">
                  Live System Diagnostics
                </h2>
                <p className="text-xs text-[var(--muted)] mt-0.5">
                  Real-time PostgreSQL connectivity, runtime environment flags, and workspace counts.
                </p>
              </div>
              <button
                type="button"
                onClick={handleRefreshHealth}
                disabled={refreshingHealth}
                className="px-3.5 py-1.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs font-semibold text-[var(--text)] hover:border-sky-500/50 disabled:opacity-50"
              >
                {refreshingHealth ? "Checking..." : "Refresh Health"}
              </button>
            </div>

            <div className="card-body space-y-5">
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                <div className="p-3.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)]">
                  <div className="text-[11px] text-[var(--muted)]">PostgreSQL</div>
                  <div className="text-base font-bold text-[var(--text)] mt-1">
                    {diagnostics.database.status === "connected" ? "Connected" : "Error"}
                  </div>
                  <div className="text-[11px] text-emerald-400">
                    {diagnostics.database.latencyMs !== null
                      ? `${diagnostics.database.latencyMs} ms`
                      : "-"}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)]">
                  <div className="text-[11px] text-[var(--muted)]">Active Bots</div>
                  <div className="text-base font-bold text-[var(--text)] mt-1">
                    {diagnostics.counts.botsActive} / {diagnostics.counts.botsTotal}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)]">
                  <div className="text-[11px] text-[var(--muted)]">Channels</div>
                  <div className="text-base font-bold text-[var(--text)] mt-1">
                    {diagnostics.counts.channelsTotal}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)]">
                  <div className="text-[11px] text-[var(--muted)]">Channel Posts</div>
                  <div className="text-base font-bold text-[var(--text)] mt-1">
                    {diagnostics.counts.postsTotal}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)]">
                  <div className="text-[11px] text-[var(--muted)]">Active Staff</div>
                  <div className="text-base font-bold text-[var(--text)] mt-1">
                    {diagnostics.counts.staffActive}
                  </div>
                </div>
              </div>

              <div className="divide-y divide-[var(--border)] text-xs">
                <div className="py-3 flex items-center justify-between gap-2">
                  <span className="text-[var(--muted)]">Media Storage Provider</span>
                  <span className="botdesk-badge font-mono">
                    {diagnostics.environment.storageProvider}
                  </span>
                </div>
                <div className="py-3 flex items-center justify-between gap-2">
                  <span className="text-[var(--muted)]">Token Encryption Key</span>
                  <span
                    className={`botdesk-badge ${
                      diagnostics.environment.encryptionConfigured ? "healthy" : "error"
                    }`}
                  >
                    {diagnostics.environment.encryptionConfigured
                      ? "Configured"
                      : "Not Configured"}
                  </span>
                </div>
                <div className="py-3 flex items-center justify-between gap-2">
                  <span className="text-[var(--muted)]">Env Public App URL</span>
                  <span className="font-mono text-[var(--text)]">
                    {diagnostics.environment.publicAppUrlEnv || "Not set (uses Workspace setting or request host)"}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Recent Audit Log */}
          <div className="hw-surface rounded-2xl overflow-hidden">
            <div className="card-header">
              <h2 className="text-base font-bold text-[var(--text)]">
                Recent Audit Log
              </h2>
              <span className="text-xs text-[var(--muted)]">Latest 10 events</span>
            </div>
            <div className="card-body overflow-x-auto">
              {diagnostics.recentAuditLogs.length === 0 ? (
                <p className="text-xs text-[var(--muted)] py-4">
                  No audit events recorded yet.
                </p>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--border)] text-[var(--muted)]">
                      <th className="py-2 pr-4 font-semibold">Action</th>
                      <th className="py-2 pr-4 font-semibold">Actor</th>
                      <th className="py-2 pr-4 font-semibold">Bot</th>
                      <th className="py-2 font-semibold">Timestamp</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)]">
                    {diagnostics.recentAuditLogs.map((log) => (
                      <tr key={log.id}>
                        <td className="py-2.5 pr-4 font-mono text-[var(--text)]">
                          {log.action}
                        </td>
                        <td className="py-2.5 pr-4 text-[var(--muted)]">
                          {log.actorEmail || "System"}
                        </td>
                        <td className="py-2.5 pr-4 text-[var(--muted)]">
                          {log.botName || "-"}
                        </td>
                        <td className="py-2.5 text-[var(--muted)]">
                          {new Date(log.createdAt).toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: User Guide */}
      {activeTab === "guide" && <WorkspaceUserGuide />}
    </div>
  );
}
