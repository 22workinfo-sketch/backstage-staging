import { FlowNodeButton, FlowNodeButtonLayout } from "./types";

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
