"use client";

import React, { useState, useEffect } from "react";
import {
  FlowGraphNode,
  FlowNodeData,
  FlowNodeButton,
  FlowNodeButtonLayout,
  TelegramButtonStyle,
  FlowNodeType,
} from "@/lib/flow/types";
import {
  resolveEffectiveButtonLayout,
  TELEGRAM_BUTTON_STYLES,
} from "@/lib/flow/button-layout";
import { safeFetchJson } from "@/lib/api-client";

interface NodeInspectorProps {
  node: FlowGraphNode | null;
  botId: string;
  onUpdateNode: (updatedNode: FlowGraphNode) => void;
  onDuplicateNode: (node: FlowGraphNode) => void;
  onDeleteNode: (nodeId: string) => void;
  onClose: () => void;
}

export function NodeInspector({
  node,
  botId,
  onUpdateNode,
  onDuplicateNode,
  onDeleteNode,
  onClose,
}: NodeInspectorProps) {
  if (!node) return null;

  const data = node.data;
  const nodeType = data.nodeType;

  // Local channels for condition selector
  const [channels, setChannels] = useState<Array<{ id: string; name: string; telegramChatId: string }>>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  useEffect(() => {
    if (nodeType === "CONDITION") {
      fetch(`/api/bots/${botId}/channels`)
        .then((r) => r.json())
        .then((d) => {
          if (d.success && Array.isArray(d.channels)) {
            setChannels(d.channels);
          }
        })
        .catch(() => {});
    }
  }, [botId, nodeType]);

  const updateData = (partial: Partial<FlowNodeData>) => {
    onUpdateNode({
      ...node,
      data: {
        ...node.data,
        ...partial,
      },
    });
  };

  // Button management helpers
  const handleAddButton = () => {
    const currentButtons = data.buttons || [];
    const newBtn: FlowNodeButton = {
      id: `btn-${Date.now()}`,
      label: `Button ${currentButtons.length + 1}`,
      actionType: "TRANSITION",
      isEnabled: true,
      order: currentButtons.length,
    };
    updateData({ buttons: [...currentButtons, newBtn] });
  };

  const handleUpdateButton = (index: number, partial: Partial<FlowNodeButton>) => {
    const currentButtons = [...(data.buttons || [])];
    currentButtons[index] = { ...currentButtons[index], ...partial };
    updateData({ buttons: currentButtons });
  };

  const handleDeleteButton = (index: number) => {
    const currentButtons = (data.buttons || []).filter((_, i) => i !== index);
    updateData({ buttons: currentButtons });
  };

  // Media upload helper
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploading(true);
    setUploadError(null);

    const formData = new FormData();
    formData.append("file", file);
    formData.append("botId", botId);

    try {
      const { ok, data: json, error } = await safeFetchJson<{
        filePath?: string;
        url?: string;
        storageKey?: string;
        filename?: string;
      }>("/api/posts/upload", {
        method: "POST",
        body: formData,
      });

      if (!ok || !json) {
        throw new Error(error || "Failed to upload file.");
      }

      const resolvedUrl =
        json.url ||
        json.filePath ||
        (json.filename ? `/api/media/posts/${json.filename}` : "");
      const resolvedStorageKey = json.storageKey || json.filename || "";

      updateData({
        mediaUrl: resolvedUrl,
        mediaStorageKey: resolvedStorageKey,
        mediaMimeType: file.type,
      });
    } catch (err: any) {
      setUploadError(err.message || "Upload error");
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="w-80 md:w-96 bg-[#0f1420] border-l border-slate-800 p-5 flex flex-col h-full overflow-y-auto text-slate-200 shadow-2xl backdrop-blur-xl">
      {/* Header */}
      <div className="flex items-center justify-between pb-4 border-b border-slate-800">
        <div>
          <span className="text-[11px] uppercase font-bold tracking-wider text-slate-500">
            Node Inspector
          </span>
          <h3 className="font-bold text-base text-white truncate max-w-[220px]">
            {data.title || node.id}
          </h3>
        </div>
        <button
          onClick={onClose}
          className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-white/10 transition-colors cursor-pointer"
        >
          ✕
        </button>
      </div>

      {/* Common Controls */}
      <div className="space-y-4 py-4 border-b border-slate-800">
        <div>
          <label className="block text-xs font-semibold text-slate-300 mb-1">
            Node Title
          </label>
          <input
            type="text"
            value={data.title || ""}
            onChange={(e) => updateData({ title: e.target.value })}
            placeholder="Step label..."
            className="w-full bg-[#0d121c] border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-[#38bdf8] focus:ring-1 focus:ring-[#38bdf8]"
          />
        </div>

        <div className="flex items-center justify-between text-xs">
          <span className="text-slate-300">Disable this step</span>
          <input
            type="checkbox"
            checked={Boolean(data.disabled)}
            onChange={(e) => updateData({ disabled: e.target.checked })}
            className="accent-[#38bdf8] rounded"
          />
        </div>
      </div>

      {/* Node Type Specific Forms */}
      <div className="py-4 space-y-4 flex-1">
        {/* TEXT NODE */}
        {nodeType === "TEXT" && (
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1">
              Message Text *
            </label>
            <textarea
              rows={4}
              value={data.text || ""}
              onChange={(e) => updateData({ text: e.target.value })}
              placeholder="Enter message text sent to user..."
              className="w-full bg-[#0d121c] border border-slate-800 rounded-xl p-2.5 text-xs text-white focus:outline-none focus:border-[#38bdf8] focus:ring-1 focus:ring-[#38bdf8] resize-y"
            />
            <p className="text-[10px] text-slate-500 mt-1">
              Supports placeholders: <code className="text-slate-400">{"{Name}"}</code>,{" "}
              <code className="text-slate-400">{"{FullName}"}</code>,{" "}
              <code className="text-slate-400">{"{Username}"}</code>
            </p>
          </div>
        )}

        {/* IMAGE / VIDEO NODE */}
        {(nodeType === "IMAGE" || nodeType === "VIDEO") && (
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Upload {nodeType === "IMAGE" ? "Photo" : "Video"}
              </label>
              <input
                type="file"
                accept={nodeType === "IMAGE" ? "image/*" : "video/*"}
                onChange={handleFileUpload}
                disabled={uploading}
                className="w-full text-xs text-slate-400 file:mr-2 file:py-1 file:px-3 file:rounded-xl file:border-0 file:text-xs file:bg-[#38bdf8] file:text-slate-950 file:font-bold hover:file:bg-[#20b3f7] cursor-pointer"
              />
              {uploading && (
                <p className="text-[11px] text-[#38bdf8] mt-1">Uploading...</p>
              )}
              {uploadError && (
                <p className="text-[11px] text-rose-400 mt-1">{uploadError}</p>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Or Direct Media URL
              </label>
              <input
                type="url"
                value={data.mediaUrl || ""}
                onChange={(e) => updateData({ mediaUrl: e.target.value })}
                placeholder="https://..."
                className="w-full bg-[#0d121c] border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-[#38bdf8] focus:ring-1 focus:ring-[#38bdf8]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Caption (Optional)
              </label>
              <textarea
                rows={2}
                value={data.caption || ""}
                onChange={(e) => updateData({ caption: e.target.value })}
                placeholder="Caption text..."
                className="w-full bg-[#0d121c] border border-slate-800 rounded-xl p-2.5 text-xs text-white focus:outline-none focus:border-[#38bdf8] focus:ring-1 focus:ring-[#38bdf8]"
              />
            </div>
          </div>
        )}

        {/* BUTTON MENU */}
        {nodeType === "BUTTON_MENU" && (
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1">
              Menu Prompt Message
            </label>
            <textarea
              rows={4}
              value={data.text || ""}
              onChange={(e) => updateData({ text: e.target.value })}
              placeholder="e.g. Please choose an option from the menu:"
              className="w-full bg-[#0d121c] border border-slate-800 rounded-xl p-2.5 text-xs text-white focus:outline-none focus:border-[#38bdf8] focus:ring-1 focus:ring-[#38bdf8] resize-y"
            />
            <p className="text-[10px] text-slate-500 mt-1">
              Supports placeholders: <code className="text-slate-400">{"{Name}"}</code>,{" "}
              <code className="text-slate-400">{"{FullName}"}</code>,{" "}
              <code className="text-slate-400">{"{Username}"}</code>
            </p>
          </div>
        )}

        {/* BUTTON MANAGER (for TEXT, BUTTON_MENU) */}
        {(nodeType === "BUTTON_MENU" || nodeType === "TEXT") && (
          <div className="space-y-2.5 pt-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-amber-300">
                Menu Buttons ({data.buttons?.length || 0})
              </span>
              <button
                type="button"
                onClick={handleAddButton}
                className="text-[11px] bg-[#0c2538] text-[#38bdf8] hover:bg-[#10344d] px-2.5 py-1 rounded-lg border border-sky-500/30 transition-colors font-medium cursor-pointer"
              >
                + Add Button
              </button>
            </div>

            {(data.buttons?.length || 0) > 0 && (
              <div className="bg-[#0d121c] p-2.5 rounded-xl border border-slate-800 space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-semibold text-slate-300">
                    Button Style in Telegram
                  </label>
                  <span
                    className={`text-[10px] px-2 py-0.5 rounded-full border font-medium ${
                      resolveEffectiveButtonLayout(data.buttons, data.buttonLayout) === "INLINE"
                        ? "bg-sky-500/15 text-[#38bdf8] border-sky-500/30"
                        : "bg-slate-800 text-slate-300 border-slate-700"
                    }`}
                  >
                    {resolveEffectiveButtonLayout(data.buttons, data.buttonLayout) === "INLINE"
                      ? "Inline Under Message"
                      : "Reply Keyboard"}
                  </span>
                </div>
                <select
                  value={data.buttonLayout || "AUTO"}
                  onChange={(e) =>
                    updateData({
                      buttonLayout: e.target.value as FlowNodeButtonLayout,
                    })
                  }
                  className="w-full bg-[#131926] border border-slate-700/80 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-[#38bdf8]"
                >
                  <option value="AUTO">Auto (Inline for URL links, Keyboard otherwise)</option>
                  <option value="INLINE">Inline Buttons (Attached under message)</option>
                  <option value="KEYBOARD">Reply Keyboard (Bottom chat tray)</option>
                </select>
                <p className="text-[10px] text-slate-400 leading-relaxed">
                  {resolveEffectiveButtonLayout(data.buttons, data.buttonLayout) === "INLINE"
                    ? "Buttons appear directly below the message bubble. URL buttons open links immediately."
                    : "Buttons appear as a persistent keyboard at the bottom of the chat."}
                </p>
              </div>
            )}

            <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
              {data.buttons?.map((btn, idx) => (
                <div
                  key={btn.id}
                  className="bg-[#0d121c] p-2.5 rounded-xl border border-slate-800 space-y-2 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <input
                      type="text"
                      value={btn.label}
                      onChange={(e) =>
                        handleUpdateButton(idx, { label: e.target.value })
                      }
                      placeholder="Button label..."
                      className="flex-1 bg-[#131926] border border-slate-700/80 rounded-lg px-2.5 py-1 text-white text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => handleDeleteButton(idx)}
                      className="text-slate-400 hover:text-rose-400 p-1 cursor-pointer"
                      title="Remove button"
                    >
                      ✕
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <label className="text-[11px] text-slate-400">Action:</label>
                    <select
                      value={btn.actionType}
                      onChange={(e) =>
                        handleUpdateButton(idx, {
                          actionType: e.target.value as any,
                        })
                      }
                      className="bg-[#131926] border border-slate-700/80 rounded-lg px-2 py-1 text-xs text-white"
                    >
                      <option value="TRANSITION">Next Step (Edge)</option>
                      <option value="URL">Open URL</option>
                      <option value="BACK">◀ Go Back</option>
                      <option value="MAIN_MENU">🏠 Main Menu</option>
                      <option value="REQUEST_CONTACT">📱 Request Phone</option>
                    </select>
                  </div>

                  {data.buttonLayout === "INLINE" && btn.actionType === "REQUEST_CONTACT" && (
                    <p className="text-[10px] text-amber-400">
                      ⚠️ Telegram inline buttons cannot request a phone number. Use Reply Keyboard style for this button.
                    </p>
                  )}

                  {btn.actionType === "URL" && (
                    <input
                      type="url"
                      value={btn.url || ""}
                      onChange={(e) =>
                        handleUpdateButton(idx, { url: e.target.value })
                      }
                      placeholder="https://..."
                      className="w-full bg-[#131926] border border-slate-700/80 rounded-lg px-2 py-1 text-xs text-white"
                    />
                  )}

                  <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                    <span className="text-[11px] text-slate-400 mr-0.5">Color:</span>
                    {TELEGRAM_BUTTON_STYLES.map((opt) => {
                      const active = (btn.style || "") === opt.value;
                      return (
                        <button
                          key={opt.label}
                          type="button"
                          onClick={() =>
                            handleUpdateButton(idx, {
                              style: (opt.value || undefined) as TelegramButtonStyle | undefined,
                            })
                          }
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium border transition-colors cursor-pointer ${
                            active
                              ? "bg-slate-800 text-white border-sky-400/60"
                              : "bg-[#131926] text-slate-400 border-slate-800 hover:text-slate-200"
                          }`}
                        >
                          <span className={`w-2 h-2 rounded-full ${opt.dotClass}`} />
                          <span>{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* CONDITION NODE */}
        {nodeType === "CONDITION" && (
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Target Channel to Check *
              </label>
              <select
                value={data.channelId || ""}
                onChange={(e) => updateData({ channelId: e.target.value })}
                className="w-full bg-[#0d121c] border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-[#38bdf8] focus:ring-1 focus:ring-[#38bdf8]"
              >
                <option value="">-- Choose Channel --</option>
                {channels.map((ch) => (
                  <option key={ch.id} value={ch.id}>
                    {ch.name} ({ch.telegramChatId})
                  </option>
                ))}
              </select>
            </div>
            <p className="text-[11px] text-slate-400 italic">
              Connect this node's 3 handles on the canvas:
              <br />• <span className="text-emerald-400 font-medium">Joined:</span> User is a verified member
              <br />• <span className="text-rose-400 font-medium">Not Joined:</span> User has not joined
              <br />• <span className="text-amber-400 font-medium">Error:</span> Telegram check failed
            </p>
          </div>
        )}

        {/* USER INPUT NODE */}
        {nodeType === "USER_INPUT" && (
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Input Prompt *
              </label>
              <textarea
                rows={3}
                value={data.inputPrompt || ""}
                onChange={(e) => updateData({ inputPrompt: e.target.value })}
                placeholder="What should the bot ask the user?"
                className="w-full bg-[#0d121c] border border-slate-800 rounded-xl p-2.5 text-xs text-white focus:outline-none focus:border-[#38bdf8] focus:ring-1 focus:ring-[#38bdf8]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Save Response to Variable *
              </label>
              <div className="flex items-center gap-1">
                <span className="text-[#38bdf8] font-mono text-sm">$</span>
                <input
                  type="text"
                  value={data.variableName || ""}
                  onChange={(e) => updateData({ variableName: e.target.value })}
                  placeholder="e.g. userName, orderNotes"
                  className="flex-1 bg-[#0d121c] border border-slate-800 rounded-xl px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-[#38bdf8] focus:ring-1 focus:ring-[#38bdf8]"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] text-slate-400 mb-0.5">
                  Min Length
                </label>
                <input
                  type="number"
                  min={0}
                  value={data.minLength ?? ""}
                  onChange={(e) =>
                    updateData({
                      minLength: e.target.value ? parseInt(e.target.value, 10) : undefined,
                    })
                  }
                  className="w-full bg-[#0d121c] border border-slate-800 rounded-lg px-2.5 py-1 text-xs text-white focus:border-[#38bdf8]"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-0.5">
                  Max Length
                </label>
                <input
                  type="number"
                  min={1}
                  value={data.maxLength ?? ""}
                  onChange={(e) =>
                    updateData({
                      maxLength: e.target.value ? parseInt(e.target.value, 10) : undefined,
                    })
                  }
                  className="w-full bg-[#0d121c] border border-slate-800 rounded-lg px-2.5 py-1 text-xs text-white focus:border-[#38bdf8]"
                />
              </div>
            </div>
          </div>
        )}

        {/* REQUEST PHONE NODE */}
        {nodeType === "REQUEST_PHONE" && (
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Prompt Explanation
              </label>
              <textarea
                rows={3}
                value={data.promptText || ""}
                onChange={(e) => updateData({ promptText: e.target.value })}
                placeholder="Explain why phone number is requested..."
                className="w-full bg-[#0d121c] border border-slate-800 rounded-xl p-2.5 text-xs text-white focus:outline-none focus:border-[#38bdf8] focus:ring-1 focus:ring-[#38bdf8]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Button Label
              </label>
              <input
                type="text"
                value={data.buttonLabel || ""}
                onChange={(e) => updateData({ buttonLabel: e.target.value })}
                placeholder="📱 Share Phone Number"
                className="w-full bg-[#0d121c] border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-[#38bdf8] focus:ring-1 focus:ring-[#38bdf8]"
              />
            </div>
          </div>
        )}

        {/* END NODE */}
        {nodeType === "END" && (
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1">
              End Completion Message
            </label>
            <textarea
              rows={3}
              value={data.endMessage || ""}
              onChange={(e) => updateData({ endMessage: e.target.value })}
              placeholder="Thank you! The flow has ended."
              className="w-full bg-[#0d121c] border border-slate-800 rounded-xl p-2.5 text-xs text-white focus:outline-none focus:border-[#38bdf8] focus:ring-1 focus:ring-[#38bdf8]"
            />
          </div>
        )}

        {/* Auto Delete Toggle */}
        <div className="pt-3 border-t border-slate-800 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-300">Auto-delete this message</span>
            <input
              type="checkbox"
              checked={Boolean(data.autoDeleteReply)}
              onChange={(e) => updateData({ autoDeleteReply: e.target.checked })}
              className="accent-[#38bdf8] rounded"
            />
          </div>

          {data.autoDeleteReply && (
            <div>
              <label className="block text-[11px] text-slate-400 mb-0.5">
                Delete after (seconds)
              </label>
              <input
                type="number"
                min={5}
                max={86400}
                value={data.deleteAfterSeconds || 30}
                onChange={(e) =>
                  updateData({
                    deleteAfterSeconds: parseInt(e.target.value, 10) || 30,
                  })
                }
                className="w-full bg-[#0d121c] border border-slate-800 rounded-lg px-2.5 py-1 text-xs text-white focus:border-[#38bdf8]"
              />
            </div>
          )}
        </div>
      </div>

      {/* Footer Actions */}
      <div className="pt-4 border-t border-slate-800 flex items-center justify-between gap-2">
        {nodeType !== "START" && (
          <button
            type="button"
            onClick={() => onDuplicateNode(node)}
            className="flex-1 bg-[#131926] hover:bg-slate-800 text-slate-200 text-xs py-2 rounded-xl border border-slate-800 transition-colors cursor-pointer"
          >
            📋 Duplicate
          </button>
        )}
        {nodeType !== "START" && (
          <button
            type="button"
            onClick={() => onDeleteNode(node.id)}
            className="bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 text-xs px-3.5 py-2 rounded-xl transition-colors cursor-pointer"
          >
            🗑️ Delete
          </button>
        )}
      </div>
    </div>
  );
}
