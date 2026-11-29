export function parseParentOrigin(value: unknown): string | null {
  if (typeof value !== "string") return null;

  try {
    const url = new URL(value);
    return (url.protocol === "https:" || url.protocol === "http:") && url.origin === value
      ? url.origin
      : null;
  } catch {
    return null;
  }
}

type PanelMessage =
  | { type: "askwell:close" }
  | { type: "askwell:resize"; height: number }
  | { type: "askwell:unread"; count: number };

export function notifyParent(parentOrigin: string | null, message: PanelMessage) {
  if (parentOrigin && window.parent !== window) {
    window.parent.postMessage(message, parentOrigin);
  }
}

const storageKey = "askwell:visitor-id";
const visitorIdPattern = /^[0-9a-f]{32}$/;

export function getVisitorId(): string {
  const generated = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  try {
    const saved = localStorage.getItem(storageKey);
    if (saved && visitorIdPattern.test(saved)) return saved;
    localStorage.setItem(storageKey, generated);
  } catch {
    // Third-party frames can be denied storage.
  }

  return generated;
}
