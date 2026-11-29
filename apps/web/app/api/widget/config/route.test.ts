import type { Database, Tables } from "@askwell/db";
import type { WidgetConfig } from "@askwell/shared";
import { createClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET, OPTIONS } from "./route";

const service = vi.hoisted(() => vi.fn<() => ReturnType<typeof createClient<Database>>>());
vi.mock("server-only", () => ({}));
vi.mock("../../../../lib/supabase/service", () => ({ createServiceClient: service }));

type ProjectConfig = {
  accounts: Pick<Tables<"accounts">, "plan">;
  widget_configs: Omit<Tables<"widget_configs">, "project_id">;
};

const savedConfig: ProjectConfig["widget_configs"] = {
  button_color: "#123456",
  position: "top-left",
  label: "Contact us",
  animation: "scale",
  header_text: "Talk to support",
  show_badge: false,
};

const expectedFree: WidgetConfig = {
  buttonColor: "#000000",
  position: "bottom-right",
  label: "Chat",
  animation: "fade",
  headerText: "How can we help?",
  showBadge: true,
};

const origin = "https://customer.example";
const request = (query = "") => new Request("https://app.example/api/widget/config" + query, {
  headers: { Origin: origin },
});

describe("public widget config", () => {
  const fetch = vi.fn<typeof globalThis.fetch>();

  beforeEach(() => {
    service.mockReset();
    fetch.mockReset();
    service.mockImplementation(() => createClient<Database>("https://example.supabase.co", "test-key", {
      global: { fetch },
    }));
  });

  it.each(["", "?key=no-prefix", "?key=pk_test&key=pk_other", "?key=pk_test&plan=pro"])(
    "rejects invalid input %s before accessing the database",
    async (query) => {
      const response = await GET(request(query));
      expect(response.status).toBe(400);
      expect(response.headers.get("access-control-allow-origin")).toBe("*");
      expect(await response.json()).toMatchObject({ error: { code: "INVALID_INPUT" } });
      expect(service).not.toHaveBeenCalled();
    },
  );

  it("returns only the Free defaults even if customization was saved before a downgrade", async () => {
    fetch.mockResolvedValue(Response.json([{ accounts: { plan: "free" }, widget_configs: savedConfig }] satisfies ProjectConfig[]));
    const response = await GET(request("?key=pk_free"));
    expect(response.status).toBe(200);
    expect(response.headers.get("access-control-allow-origin")).toBe("*");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual(expectedFree);
    expect(fetch).toHaveBeenCalledTimes(1);
    const url = new URL(String(fetch.mock.calls[0][0]));
    expect(url.pathname).toBe("/rest/v1/projects");
    expect(url.searchParams.get("public_key")).toBe("eq.pk_free");
    expect(url.searchParams.get("select")).toBe("accounts(plan),widget_configs(button_color,position,label,animation,header_text,show_badge)");
  });

  it("returns the stored Pro config without project or account data", async () => {
    fetch.mockResolvedValue(Response.json([{ accounts: { plan: "pro" }, widget_configs: savedConfig }] satisfies ProjectConfig[]));
    const response = await GET(request("?key=pk_pro"));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      buttonColor: "#123456",
      position: "top-left",
      label: "Contact us",
      animation: "scale",
      headerText: "Talk to support",
      showBadge: false,
    } satisfies WidgetConfig);
  });

  it("returns a CORS-readable API error for an unknown key", async () => {
    fetch.mockResolvedValue(Response.json([]));
    const response = await GET(request("?key=pk_unknown"));
    expect(response.status).toBe(404);
    expect(response.headers.get("access-control-allow-origin")).toBe("*");
    expect(await response.json()).toMatchObject({ error: { code: "NOT_FOUND" } });
  });

  it("returns a generic API error when the lookup fails", async () => {
    fetch.mockResolvedValue(Response.json({ message: "private database detail" }, { status: 500 }));
    const response = await GET(request("?key=pk_test"));
    expect(response.status).toBe(500);
    expect(response.headers.get("access-control-allow-origin")).toBe("*");
    expect(await response.json()).toEqual({
      error: { code: "INTERNAL_ERROR", message: "Unable to load the widget configuration." },
    });
  });

  it("permits cross-origin preflight for GET", () => {
    const response = OPTIONS();
    expect(response.status).toBe(204);
    expect(response.headers.get("access-control-allow-origin")).toBe("*");
    expect(response.headers.get("access-control-allow-methods")?.split(", ")).toContain("GET");
  });
});
