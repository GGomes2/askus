import { afterEach, describe, expect, it, vi } from "vitest";
import { getVisitorId, notifyParent, parseParentOrigin } from "./protocol";

afterEach(() => vi.unstubAllGlobals());

describe("parent messaging", () => {
  it.each(["https://example.com", "http://localhost:8080", "https://[::1]:8443"])(
    "accepts the canonical origin %s",
    (origin) => expect(parseParentOrigin(origin)).toBe(origin),
  );

  it.each([
    undefined,
    ["https://example.com", "https://other.example"],
    "*",
    "null",
    "file://",
    "https://example.com/",
    "https://example.com:443",
    "https://EXAMPLE.com",
    "https://example.com?query",
    "https://user@example.com",
    " https://example.com",
  ])("rejects %j as a parent origin", (origin) => {
    expect(parseParentOrigin(origin)).toBeNull();
  });

  it("targets the supplied origin and skips absent origins and top-level pages", () => {
    const postMessage = vi.fn();
    const parent = { postMessage };
    const child = { parent };
    vi.stubGlobal("window", child);
    notifyParent("https://example.com", { type: "askwell:resize", height: 540 });
    notifyParent(null, { type: "askwell:close" });
    vi.stubGlobal("window", parent);
    Object.assign(parent, { parent });
    notifyParent("https://example.com", { type: "askwell:unread", count: 1 });
    expect(postMessage).toHaveBeenCalledExactlyOnceWith(
      { type: "askwell:resize", height: 540 },
      "https://example.com",
    );
  });
});

describe("visitor ID", () => {
  it("reuses the random ID from storage", () => {
    const data = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => data.get(key),
      setItem: (key: string, value: string) => data.set(key, value),
    });
    const id = getVisitorId();
    expect(id).toMatch(/^[0-9a-f]{32}$/);
    expect(getVisitorId()).toBe(id);
  });

  it("generates an ID when iframe storage is unavailable", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => { throw new DOMException("Storage is unavailable", "SecurityError"); },
    });
    expect(getVisitorId()).toMatch(/^[0-9a-f]{32}$/);
  });
});
