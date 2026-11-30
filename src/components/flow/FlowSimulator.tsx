"use client";

import React, { useState, useEffect } from "react";
import { FlowGraph, FlowNodeType, TelegramButtonStyle } from "@/lib/flow/types";
import {
  resolveEffectiveButtonLayout,
  getTelegramButtonStyleMeta,
} from "@/lib/flow/button-layout";

interface FlowSimulatorProps {
  graph: FlowGraph;
  botName: string;
  onClose: () => void;
}

interface SimMessage {
  id: string;
  sender: "bot" | "user" | "system";
  text?: string;
  mediaUrl?: string;
  mediaType?: "IMAGE" | "VIDEO";
  caption?: string;
  buttons?: Array<{
    id: string;
    label: string;
    actionType: string;
    url?: string | null;
    style?: TelegramButtonStyle | null;
  }>;
  buttonStyle?: "INLINE" | "KEYBOARD";
  isInputPrompt?: boolean;
}

function previewPlaceholders(text: string): string {
  return text
    .replace(/\{(?:Name|name|firstName|first_name)\}/g, "Alex")
    .replace(/\{(?:FullName|fullName|full_name)\}/g, "Alex Smith")
    .replace(/\{(?:Username|username)\}/g, "@alex");
}

export function FlowSimulator({ graph, botName, onClose }: FlowSimulatorProps) {
  const [messages, setMessages] = useState<SimMessage[]>([]);
  const [currentNodeId, setCurrentNodeId] = useState<string | null>(null);
  const [userInputText, setUserInputText] = useState("");
  const [waitingForInput, setWaitingForInput] = useState<{
    nodeId: string;
    variableName: string;
    minLength?: number;
    maxLength?: number;
  } | null>(null);

  // Initialize simulation from START node
  useEffect(() => {
    restartSimulation();
  }, [graph]);

  const restartSimulation = () => {
    const startNode = graph.nodes.find((n) => n.data.nodeType === "START");
    if (!startNode) return;

    setMessages([
      {
        id: "sys-start",
        sender: "system",
        text: `Starting interactive simulation for @${botName}. (No real messages sent)`,
      },
    ]);
    setWaitingForInput(null);

    // Find first connected node
    const edge = graph.edges.find((e) => e.source === startNode.id);
    if (edge) {
      stepToNode(edge.target);
    }
  };

  const stepToNode = (nodeId: string) => {
    const node = graph.nodes.find((n) => n.id === nodeId);
    if (!node) return;

    setCurrentNodeId(nodeId);
    const data = node.data;
    const type = data.nodeType;

    const newMsgs: SimMessage[] = [];

    if (type === "IMAGE") {
      newMsgs.push({
        id: `msg-${Date.now()}-img`,
        sender: "bot",
        mediaUrl: data.mediaUrl || undefined,
        mediaType: "IMAGE",
        caption: data.caption || undefined,
      });

      // If no buttons, auto-advance
      if (!data.buttons || data.buttons.length === 0) {
        setMessages((prev) => [...prev, ...newMsgs]);
        const nextEdge = graph.edges.find((e) => e.source === nodeId);
        if (nextEdge) {
          stepToNode(nextEdge.target);
        }
        return;
      }
    }

    if (type === "VIDEO") {
      newMsgs.push({
        id: `msg-${Date.now()}-vid`,
        sender: "bot",
        mediaUrl: data.mediaUrl || undefined,
        mediaType: "VIDEO",
        caption: data.caption || undefined,
      });

      if (!data.buttons || data.buttons.length === 0) {
        setMessages((prev) => [...prev, ...newMsgs]);
        const nextEdge = graph.edges.find((e) => e.source === nodeId);
        if (nextEdge) {
          stepToNode(nextEdge.target);
        }
        return;
      }
    }

    if (type === "TEXT") {
      const enabledBtns = (data.buttons || []).filter((b) => b.isEnabled);
      const hasButtons = enabledBtns.length > 0;
      newMsgs.push({
        id: `msg-${Date.now()}-txt`,
        sender: "bot",
        text: previewPlaceholders(data.text || "..."),
        buttons: hasButtons ? enabledBtns : undefined,
        buttonStyle: hasButtons
          ? resolveEffectiveButtonLayout(enabledBtns, data.buttonLayout)
          : undefined,
      });

      if (!hasButtons) {
        setMessages((prev) => [...prev, ...newMsgs]);
        const nextEdge = graph.edges.find((e) => e.source === nodeId);
        if (nextEdge) {
          stepToNode(nextEdge.target);
        }
        return;
      }
    }

    if (type === "BUTTON_MENU") {
      const enabledBtns = (data.buttons || []).filter((b) => b.isEnabled);
      newMsgs.push({
        id: `msg-${Date.now()}-menu`,
        sender: "bot",
        text: previewPlaceholders(data.text || "Please choose an option:"),
        buttons: enabledBtns,
        buttonStyle: resolveEffectiveButtonLayout(enabledBtns, data.buttonLayout),
      });
    }

    if (type === "REQUEST_PHONE") {
      newMsgs.push({
        id: `msg-${Date.now()}-phone`,
        sender: "bot",
        text: data.promptText || "Please share your contact:",
        buttons: [
          {
            id: "btn-phone-sim",
            label: data.buttonLabel || "📱 Share Phone Number",
            actionType: "REQUEST_CONTACT",
          },
        ],
      });
    }

    if (type === "USER_INPUT") {
      setWaitingForInput({
        nodeId: node.id,
        variableName: data.variableName || "input",
        minLength: data.minLength,
        maxLength: data.maxLength,
      });
      newMsgs.push({
        id: `msg-${Date.now()}-input`,
        sender: "bot",
        text: data.inputPrompt || "Please enter text:",
        isInputPrompt: true,
      });
    }

    if (type === "CONDITION") {
      newMsgs.push({
        id: `msg-${Date.now()}-cond`,
        sender: "system",
        text: `🔀 Channel Condition: Choose membership status to simulate:`,
        buttons: [
          { id: "sim-joined", label: "✅ Simulate: Joined", actionType: "SIM_JOINED" },
          { id: "sim-not-joined", label: "❌ Simulate: Not Joined", actionType: "SIM_NOT_JOINED" },
          { id: "sim-error", label: "⚠️ Simulate: API Error", actionType: "SIM_ERROR" },
        ],
      });
    }

    if (type === "END") {
      newMsgs.push({
        id: `msg-${Date.now()}-end`,
        sender: "bot",
        text: data.endMessage || "Flow completed.",
        buttons: [{ id: "restart", label: "🔄 Restart Simulation", actionType: "RESTART" }],
      });
    }

    setMessages((prev) => [...prev, ...newMsgs]);
  };

  const handleButtonClick = (button: { id: string; label: string; actionType: string; url?: string | null }) => {
    // Echo user click
    setMessages((prev) => [
      ...prev,
      {
        id: `msg-${Date.now()}-user`,
        sender: "user",
        text: button.label,
      },
    ]);

    if (button.actionType === "URL") {
      setMessages((prev) => [
        ...prev,
        {
          id: `msg-${Date.now()}-url`,
          sender: "system",
          text: `🔗 URL button would open: ${button.url || "https://..."}`,
        },
      ]);
      return;
    }

    if (button.actionType === "RESTART" || button.actionType === "MAIN_MENU") {
      restartSimulation();
      return;
    }

    if (button.actionType === "REQUEST_CONTACT") {
      setMessages((prev) => [
        ...prev,
        {
          id: `msg-${Date.now()}-phone-shared`,
          sender: "system",
          text: `📱 Simulated phone sharing: +1 (555) 019-2834 (Verified)`,
        },
      ]);
      const nextEdge = graph.edges.find((e) => e.source === currentNodeId);
      if (nextEdge) stepToNode(nextEdge.target);
      return;
    }

    // Condition simulator outcomes
    if (button.actionType === "SIM_JOINED") {
      const edge = graph.edges.find((e) => e.source === currentNodeId && e.sourceHandle === "joined");
      if (edge) stepToNode(edge.target);
      else setMessages((prev) => [...prev, { id: `m-${Date.now()}`, sender: "system", text: "No 'joined' edge configured." }]);
      return;
    }
    if (button.actionType === "SIM_NOT_JOINED") {
      const edge = graph.edges.find((e) => e.source === currentNodeId && e.sourceHandle === "not_joined");
      if (edge) stepToNode(edge.target);
      else setMessages((prev) => [...prev, { id: `m-${Date.now()}`, sender: "system", text: "No 'not_joined' edge configured." }]);
      return;
    }
    if (button.actionType === "SIM_ERROR") {
      const edge = graph.edges.find((e) => e.source === currentNodeId && e.sourceHandle === "verification_error");
      if (edge) stepToNode(edge.target);
      else setMessages((prev) => [...prev, { id: `m-${Date.now()}`, sender: "system", text: "⚠️ Verification error: No explicit edge, fallback warning triggered." }]);
      return;
    }

    // Standard transition
    const edge =
      graph.edges.find((e) => e.source === currentNodeId && e.sourceHandle === button.id) ||
      graph.edges.find((e) => e.source === currentNodeId);

    if (edge) {
      stepToNode(edge.target);
    } else {
      setMessages((prev) => [
        ...prev,
        {
          id: `msg-${Date.now()}-no-edge`,
          sender: "system",
          text: "ℹ️ No outgoing edge connected for this button.",
        },
      ]);
    }
  };

  const handleSendUserInput = (e: React.FormEvent) => {
    e.preventDefault();
    if (!waitingForInput) return;

    const trimmed = userInputText.trim();
    if (!trimmed) return;

    if (waitingForInput.minLength && trimmed.length < waitingForInput.minLength) {
      setMessages((prev) => [
        ...prev,
        {
          id: `m-${Date.now()}`,
          sender: "system",
          text: `⚠️ Input too short (min ${waitingForInput.minLength} chars).`,
        },
      ]);
      return;
    }

    setMessages((prev) => [
      ...prev,
      { id: `m-${Date.now()}-u`, sender: "user", text: trimmed },
      {
        id: `m-${Date.now()}-v`,
        sender: "system",
        text: `💾 Saved to $${waitingForInput.variableName} = "${trimmed}"`,
      },
    ]);

    const inputNodeId = waitingForInput.nodeId;
    setWaitingForInput(null);
    setUserInputText("");

    const edge = graph.edges.find((e) => e.source === inputNodeId);
    if (edge) {
      stepToNode(edge.target);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4 animate-fade-in">
      <div className="bg-[#0f1420] border border-slate-800 rounded-2xl w-full max-w-md h-[640px] flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="bg-[#0d121c] px-4 py-3 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-[#38bdf8] animate-pulse" />
            <span className="font-bold text-sm text-white">
              Telegram Simulator (@{botName})
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={restartSimulation}
              className="text-xs bg-[#131926] hover:bg-slate-800 text-slate-200 px-2.5 py-1 rounded-lg border border-slate-700/80 transition-colors cursor-pointer"
            >
              🔄 Restart
            </button>
            <button
              onClick={onClose}
              className="text-slate-400 hover:text-white p-1 cursor-pointer"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Message Thread */}
        <div className="flex-1 p-4 overflow-y-auto space-y-3 bg-[#090d16]">
          {messages.map((m) => (
            <div
              key={m.id}
              className={`flex flex-col ${
                m.sender === "user"
                  ? "items-end"
                  : m.sender === "system"
                  ? "items-center"
                  : "items-start"
              }`}
            >
              {m.sender === "system" ? (
                <div className="bg-[#131926] border border-slate-800 text-slate-400 text-[11px] px-3 py-1.5 rounded-xl max-w-[90%] text-center">
                  {m.text}
                  {m.buttons && (
                    <div className="mt-2 flex flex-wrap gap-1.5 justify-center">
                      {m.buttons.map((b) => (
                        <button
                          key={b.id}
                          onClick={() => handleButtonClick(b)}
                          className="bg-[#0d121c] hover:bg-slate-800 text-slate-200 border border-slate-800 text-[11px] font-medium px-2.5 py-1 rounded-lg transition-colors cursor-pointer"
                        >
                          {b.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div
                  className={`max-w-[85%] rounded-2xl p-3 text-xs shadow-md ${
                    m.sender === "user"
                      ? "bg-[#0c2538] border border-sky-500/30 text-white rounded-br-sm"
                      : "bg-[#131926] border border-slate-800 text-slate-200 rounded-bl-sm"
                  }`}
                >
                  {m.mediaUrl && (
                    <div className="mb-2 rounded-xl overflow-hidden bg-black/40 border border-slate-800 p-2 text-center text-slate-400">
                      <span>{m.mediaType === "IMAGE" ? "🖼️ [Photo Preview]" : "🎥 [Video Preview]"}</span>
                      <p className="text-[10px] truncate">{m.mediaUrl}</p>
                    </div>
                  )}

                  {m.text && <p className="whitespace-pre-wrap leading-relaxed">{m.text}</p>}
                  {m.caption && <p className="mt-1 text-slate-400 italic">{m.caption}</p>}

                  {/* Buttons inside bot message */}
                  {m.buttons && m.buttons.length > 0 && (
                    <div className="mt-2.5 pt-2 border-t border-slate-800 space-y-1.5">
                      <span className="text-[9px] uppercase tracking-wider text-slate-500 font-semibold block">
                        {m.buttonStyle === "INLINE" ? "Inline Buttons" : "Reply Keyboard"}
                      </span>
                      <div
                        className={
                          m.buttonStyle === "INLINE"
                            ? "flex flex-col gap-1.5"
                            : "flex flex-wrap gap-1.5"
                        }
                      >
                        {m.buttons.map((btn) => {
                          const styleMeta = getTelegramButtonStyleMeta(btn.style);
                          return (
                            <button
                              key={btn.id}
                              onClick={() => handleButtonClick(btn)}
                              className={`${styleMeta.previewClass} text-xs px-3 py-1.5 rounded-lg border transition-colors cursor-pointer ${
                                m.buttonStyle === "INLINE"
                                  ? "w-full flex items-center justify-between"
                                  : ""
                              }`}
                            >
                              <span>{btn.label}</span>
                              {btn.actionType === "URL" && (
                                <span
                                  className={`text-[10px] ${
                                    btn.style ? "text-white/90" : "text-[#38bdf8]"
                                  }`}
                                >
                                  ↗
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>

        {/* User Input Bar */}
        <div className="p-3 bg-[#0d121c] border-t border-slate-800">
          {waitingForInput ? (
            <form onSubmit={handleSendUserInput} className="flex gap-2">
              <input
                type="text"
                value={userInputText}
                onChange={(e) => setUserInputText(e.target.value)}
                placeholder={`Type response for $${waitingForInput.variableName}...`}
                className="flex-1 bg-[#131926] border border-slate-700/80 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-[#38bdf8]"
                autoFocus
              />
              <button
                type="submit"
                className="bg-[#38bdf8] hover:bg-[#20b3f7] text-slate-950 font-bold text-xs px-3.5 py-2 rounded-xl transition-colors cursor-pointer"
              >
                Send
              </button>
            </form>
          ) : (
            <div className="text-[11px] text-center text-slate-500 italic">
              Tap buttons above or restart to simulate navigation.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
