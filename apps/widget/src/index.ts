import { WIDGET_ANIMATIONS, WIDGET_POSITIONS, type WidgetConfig } from "@askwell/shared";

const panelStyles = `
  :host {
    all: initial;
    position: fixed;
    z-index: 2147483647;
  }

  div {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 12px;
  }

  :host([data-position^="top-"]) div { flex-direction: column-reverse; }
  :host([data-position$="-left"]) div { align-items: flex-start; }
  :host([data-position^="top-"]) { top: 16px; }
  :host([data-position^="bottom-"]) { bottom: 16px; }
  :host([data-position$="-left"]) { left: 16px; }
  :host([data-position$="-right"]) { right: 16px; }

  button {
    appearance: none;
    border: 0;
    border-radius: 999px;
    cursor: pointer;
    min-height: 44px;
    max-width: calc(100vw - 32px);
    overflow-wrap: anywhere;
    padding: 8px 16px;
    font: 600 16px/1.25 system-ui, sans-serif;
  }

  span {
    margin-inline-start: 8px;
    border-radius: 999px;
    padding: 2px 6px;
    color: white;
    background: #222;
    font-size: 12px;
  }

  iframe {
    width: min(380px, calc(100vw - 32px));
    height: 540px;
    max-height: calc(100dvh - 100px);
    border: 0;
    border-radius: 16px;
    background: white;
    box-shadow: 0 8px 32px #0003;
  }

  @media (prefers-reduced-motion: no-preference) {
    iframe[data-animation="fade"]:not([hidden]) { animation: fade 180ms ease-out; }
    iframe[data-animation="slide"]:not([hidden]) { animation: slide 180ms ease-out; }
    iframe[data-animation="scale"]:not([hidden]) { animation: scale 180ms ease-out; }
  }

  @keyframes fade { from { opacity: 0; } }
  @keyframes slide { from { opacity: 0; transform: translateY(12px); } }
  @keyframes scale { from { opacity: 0; transform: scale(.96); } }
`;

function mount(config: WidgetConfig, panelUrl: URL) {
  const host = document.createElement("askwell-widget");
  host.dataset.position = config.position;
  const shadow = host.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.textContent = panelStyles;

  const container = document.createElement("div");
  const button = document.createElement("button");
  button.type = "button";
  button.style.backgroundColor = config.buttonColor;
  const [red, green, blue] = config.buttonColor.slice(1).match(/../g)!.map((part) => {
    const sRGB = Number.parseInt(part, 16) / 255;
    return sRGB <= 0.04045 ? sRGB / 12.92 : ((sRGB + 0.055) / 1.055) ** 2.4;
  });
  button.style.color = red * 0.2126 + green * 0.7152 + blue * 0.0722 > 0.179 ? "#000" : "#fff";
  button.append(config.label);
  button.setAttribute("aria-expanded", "false");
  button.setAttribute("aria-controls", "askwell-panel");
  const unread = document.createElement("span");
  unread.hidden = true;
  button.append(unread);

  const iframe = document.createElement("iframe");
  iframe.id = "askwell-panel";
  iframe.title = config.headerText;
  iframe.dataset.animation = config.animation;
  iframe.hidden = true;

  function setOpen(open: boolean) {
    if (open && !iframe.hasAttribute("src")) iframe.src = panelUrl.href;
    iframe.hidden = !open;
    button.setAttribute("aria-expanded", String(open));
    if (open) iframe.focus();
    else button.focus();
  }

  button.addEventListener("click", () => setOpen(iframe.hidden === true));
  window.addEventListener("message", (event: MessageEvent<unknown>) => {
    if (event.origin !== panelUrl.origin || event.source !== iframe.contentWindow) return;

    const message = event.data;
    if (!message || typeof message !== "object" || !("type" in message)) return;
    switch (message.type) {
      case "askwell:close":
        if (!iframe.hidden) setOpen(false);
        break;
      case "askwell:resize":
        if ("height" in message && typeof message.height === "number"
          && Number.isFinite(message.height) && message.height > 0) {
          iframe.style.height = `${Math.min(message.height, 800)}px`;
        }
        break;
      case "askwell:unread":
        if ("count" in message && typeof message.count === "number"
          && Number.isSafeInteger(message.count) && message.count >= 0) {
          unread.hidden = message.count === 0;
          unread.textContent = message.count > 99 ? "99+" : String(message.count);
          unread.setAttribute("aria-label", `${message.count} unread messages`);
        }
        break;
    }
  });

  container.append(iframe, button);
  shadow.append(style, container);
  document.body.append(host);
}

function isWidgetConfig(value: unknown): value is WidgetConfig {
  if (!value || typeof value !== "object") return false;
  const config = value as Record<string, unknown>;
  return typeof config.buttonColor === "string" && /^#[\da-f]{6}$/i.test(config.buttonColor)
    && WIDGET_POSITIONS.some((position) => position === config.position)
    && typeof config.label === "string" && config.label.trim().length > 0
    && WIDGET_ANIMATIONS.some((animation) => animation === config.animation)
    && typeof config.headerText === "string" && config.headerText.trim().length > 0
    && typeof config.showBadge === "boolean";
}

async function initialize(script: HTMLScriptElement) {
  const key = script.dataset.key;
  if (!key || !/^pk_[A-Za-z0-9_-]+$/.test(key)) return;

  const scriptUrl = new URL(script.src);
  const configUrl = new URL("/api/widget/config", scriptUrl);
  configUrl.searchParams.set("key", key);
  const response = await fetch(configUrl, { credentials: "omit" });
  if (!response.ok) return;

  const config: unknown = await response.json();
  if (!isWidgetConfig(config)) return;

  const panelUrl = new URL("/embed", scriptUrl);
  panelUrl.searchParams.set("key", key);
  panelUrl.searchParams.set("parentOrigin", window.location.origin);

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => mount(config, panelUrl), { once: true });
  } else {
    mount(config, panelUrl);
  }
}

const script = document.currentScript;
if (script instanceof HTMLScriptElement && script.src) {
  void initialize(script).catch(() => {});
}
