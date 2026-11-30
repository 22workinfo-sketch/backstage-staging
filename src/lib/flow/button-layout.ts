import { FlowNodeButton, FlowNodeButtonLayout, TelegramButtonStyle } from "./types";

export const TELEGRAM_BUTTON_STYLES: ReadonlyArray<{
  value: TelegramButtonStyle | "";
  label: string;
  dotClass: string;
  previewClass: string;
}> = [
  {
    value: "",
    label: "Default",
    dotClass: "bg-slate-400",
    previewClass:
      "bg-[#0d121c] hover:bg-[#0c2538] text-slate-200 hover:text-[#38bdf8] border-slate-800 hover:border-sky-500/30",
  },
  {
    value: "primary",
    label: "Blue",
    dotClass: "bg-sky-500",
    previewClass:
      "bg-sky-600/90 hover:bg-sky-500 text-white border-sky-400/50",
  },
  {
    value: "success",
    label: "Green",
    dotClass: "bg-emerald-500",
    previewClass:
      "bg-emerald-600/90 hover:bg-emerald-500 text-white border-emerald-400/50",
  },
  {
    value: "danger",
    label: "Red",
    dotClass: "bg-rose-500",
    previewClass:
      "bg-rose-600/90 hover:bg-rose-500 text-white border-rose-400/50",
  },
];

export function getTelegramButtonStyleMeta(style?: TelegramButtonStyle | null) {
  return (
    TELEGRAM_BUTTON_STYLES.find((s) => s.value === (style || "")) ||
    TELEGRAM_BUTTON_STYLES[0]
  );
}

/**
 * Resolves whether a V2 node's buttons should render as Telegram Inline buttons
 * (attached directly beneath the message) or a Reply Keyboard (bottom input tray).
 *
 * - "INLINE": Inline buttons whenever at least one enabled button is supported inline.
 * - "KEYBOARD": Classic Telegram Reply Keyboard.
 * - "AUTO" / undefined: Inline automatically when all enabled buttons are URL links;
 *   Reply Keyboard otherwise for backwards compatibility.
 */
export function resolveEffectiveButtonLayout(
  buttons: FlowNodeButton[] | undefined,
  configuredLayout?: FlowNodeButtonLayout
): "INLINE" | "KEYBOARD" {
  const enabled = (buttons || []).filter((b) => b.isEnabled);
  if (enabled.length === 0) return "KEYBOARD";

  if (configuredLayout === "KEYBOARD") {
    return "KEYBOARD";
  }

  if (configuredLayout === "INLINE") {
    const contactOnly = enabled.every((b) => b.actionType === "REQUEST_CONTACT");
    return contactOnly ? "KEYBOARD" : "INLINE";
  }

  const allUrls = enabled.every(
    (b) => b.actionType === "URL" && typeof b.url === "string" && b.url.trim().length > 0
  );
  return allUrls ? "INLINE" : "KEYBOARD";
}
