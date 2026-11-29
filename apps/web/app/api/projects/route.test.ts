import type { Database, Tables } from "@askwell/db";
import { createClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { asApiRole, createTestDatabase } from "../../../../../packages/db/supabase-pglite";
import { DELETE, PATCH } from "./[id]/route";
import { GET, POST } from "./route";

const mocks = vi.hoisted(() => ({
  auth: vi.fn<() => Promise<{ userId: string | null }>>(),
  owner: vi.fn<() => Promise<ReturnType<typeof createClient<Database>>>>(),
  service: vi.fn<() => ReturnType<typeof createClient<Database>>>(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@clerk/nextjs/server", () => ({ auth: mocks.auth }));
vi.mock("../../../lib/supabase/owner", () => ({ createOwnerClient: mocks.owner }));
vi.mock("../../../lib/supabase/service", () => ({ createServiceClient: mocks.service }));

const alice = "user_alice";
const bob = "user_bob";
const url = "https://example.supabase.co";
const request = (method: string, body?: string) => new Request(url, { method, body });
const params = (id: string) => ({ params: Promise.resolve({ id }) });
const create = (name: string) => POST(request("POST", JSON.stringify({ name })));

describe("project routes", () => {
  let db: Awaited<ReturnType<typeof createTestDatabase>>;

  // Fake the Data API transport while exercising the typed SDK and actual RLS and RPC.
  function client(identity: Parameters<typeof asApiRole>[1]) {
    const fetch: typeof globalThis.fetch = async (input, init) => {
      const target = new URL(String(input));
      const method = init?.method ?? "GET";
      const body = typeof init?.body === "string" ? init.body : "{}";
      const filter = (column: string) => target.searchParams.get(column)?.replace(/^eq\./, "");
      try {
        const rows = await asApiRole(db, identity, async (tx) => {
          switch (`${method} ${target.pathname}`) {
            case "GET /rest/v1/accounts":
              return (await tx.query<Pick<Tables<"accounts">, "plan">>(
                "select plan from public.accounts where clerk_user_id = $1", [filter("clerk_user_id")],
              )).rows;
            case "POST /rest/v1/accounts": {
              const account: Database["public"]["Tables"]["accounts"]["Insert"] = JSON.parse(body);
              return (await tx.query(
                "insert into public.accounts (clerk_user_id, plan) values ($1, $2) on conflict do nothing",
                [account.clerk_user_id, account.plan],
              )).rows;
            }
            case "GET /rest/v1/projects":
              return (await tx.query<Tables<"projects">>(
                "select * from public.projects order by created_at desc, id",
              )).rows;
            case "POST /rest/v1/rpc/create_project": {
              const args: Database["public"]["Functions"]["create_project"]["Args"] = JSON.parse(body);
              return (await tx.query<Tables<"projects">>(
                "select * from public.create_project($1, $2, $3)", [args.p_owner_id, args.p_name, args.p_project_limit],
              )).rows;
            }
            case "PATCH /rest/v1/projects": {
              const update: Database["public"]["Tables"]["projects"]["Update"] = JSON.parse(body);
              return (await tx.query<Tables<"projects">>(
                "update public.projects set name = $1 where id = $2 returning *", [update.name, filter("id")],
              )).rows;
            }
            case "DELETE /rest/v1/projects":
              return (await tx.query<Pick<Tables<"projects">, "id">>(
                "delete from public.projects where id = $1 returning id", [filter("id")],
              )).rows;
            default:
              throw new Error(`Unexpected fake request: ${method} ${target.pathname}`);
          }
        });
        const accept = new Headers(init?.headers).get("accept");
        return Response.json(accept === "application/vnd.pgrst.object+json" ? rows[0] : rows);
      } catch (cause) {
        if (!(cause instanceof Error) || !("code" in cause)) throw cause;
        return Response.json({ code: cause.code, message: cause.message }, { status: 400 });
      }
    };
    return createClient<Database>(url, "test-key", { global: { fetch } });
  }

  beforeAll(async () => {
    db = await createTestDatabase();
  }, 30_000);

  beforeEach(async () => {
    await db.exec("truncate public.accounts cascade");
    await db.query("insert into public.accounts (clerk_user_id, plan) values ($1, 'free'), ($2, 'pro')", [alice, bob]);
    vi.clearAllMocks();
    signIn(alice);
    mocks.service.mockImplementation(() => client({ role: "service_role" }));
  });

  afterAll(async () => {
    await db?.close();
  });

  function signIn(userId: string | null) {
    mocks.auth.mockResolvedValue({ userId });
    mocks.owner.mockImplementation(async () => client({ role: "authenticated", subject: userId }));
  }

  it("requires a Clerk session for every method", async () => {
    signIn(null);
    const responses = await Promise.all([
      GET(), create("Project"), PATCH(request("PATCH", "{}"), params("bad")), DELETE(request("DELETE"), params("bad")),
    ]);
    for (const response of responses) {
      expect(response.status).toBe(401);
      expect(await response.json()).toMatchObject({ error: { code: "UNAUTHENTICATED" } });
    }
    expect(mocks.owner).not.toHaveBeenCalled();
    expect(mocks.service).not.toHaveBeenCalled();
  });

  it("rejects malformed JSON, blank names, extra fields, and invalid IDs", async () => {
    const responses = await Promise.all([
      POST(request("POST", "{")),
      create("  "),
      POST(request("POST", '{"name":"A","plan":"pro","owner_id":"user_bob"}')),
      PATCH(request("PATCH", '{"name":"A"}'), params("bad")),
      PATCH(request("PATCH", '{"name":" " }'), params("e56cea7d-39da-446e-b441-528374fbbfa1")),
      DELETE(request("DELETE"), params("bad")),
    ]);
    for (const response of responses) {
      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({ error: { code: "INVALID_INPUT" } });
    }
    expect(mocks.service).not.toHaveBeenCalled();
  });

  it("lists, renames and deletes only the signed-in owner's projects", async () => {
    signIn(bob);
    const { project: foreign } = await (await create("Bob's project")).json();
    signIn(alice);
    expect(await (await GET()).json()).toEqual({ projects: [] });
    const created = await create("  Alice's project  ");
    expect(created.status).toBe(201);
    const { project } = await created.json();
    expect(project).toEqual({
      id: expect.any(String), name: "Alice's project", publicKey: expect.stringMatching(/^pk_[a-f0-9]{32}$/),
      messagesUsed: 0, messageLimit: 100, periodStart: expect.any(String), createdAt: expect.any(String),
    });
    const rename = () => request("PATCH", '{"name":"  Renamed  "}');
    const foreignRename = await PATCH(rename(), params(foreign.id));
    const foreignDelete = await DELETE(request("DELETE"), params(foreign.id));
    expect(foreignRename.status).toBe(404);
    expect(foreignDelete.status).toBe(404);
    const renamed = await PATCH(rename(), params(project.id));
    expect(renamed.status).toBe(200);
    const updated = { ...project, name: "Renamed" };
    expect(await renamed.json()).toEqual({ project: updated });
    expect(await (await GET()).json()).toEqual({ projects: [updated] });
    const deleted = await DELETE(request("DELETE"), params(project.id));
    expect(deleted.status).toBe(204);
    expect(await deleted.text()).toBe("");
    expect((await DELETE(request("DELETE"), params(project.id))).status).toBe(404);
    expect(await (await GET()).json()).toEqual({ projects: [] });
    signIn(bob);
    expect(await (await GET()).json()).toEqual({ projects: [foreign] });
    expect(mocks.service).toHaveBeenCalledTimes(2);
  });

  it("provisions a Free account on first create when the dashboard has not been opened", async () => {
    signIn("user_new");
    expect((await create("First")).status).toBe(201);
    expect((await create("Second")).status).toBe(409);
  });

  it.each([[alice, 1], [bob, 5]] as const)("enforces %s's quota of %i across concurrent requests", async (user, limit) => {
    signIn(user);
    const responses = await Promise.all(Array.from({ length: limit + 2 }, (_, index) => create(`Project ${index}`)));
    expect(responses.filter((response) => response.status === 201)).toHaveLength(limit);
    const rejected = responses.filter((response) => response.status === 409);
    expect(rejected).toHaveLength(2);
    for (const response of rejected) {
      expect(await response.json()).toMatchObject({ error: { code: "LIMIT_REACHED" } });
    }

    const { rows } = await db.query(
      "select p.public_key, w.* from public.projects p join public.widget_configs w on w.project_id = p.id where p.owner_id = $1",
      [user],
    );
    expect(rows).toHaveLength(limit);
    for (const row of rows) {
      expect(row).toMatchObject({
        public_key: expect.stringMatching(/^pk_[a-f0-9]{32}$/),
        button_color: "#000000", position: "bottom-right", label: "Chat",
        animation: "fade", header_text: "How can we help?", show_badge: true,
      });
    }
    const { projects } = await (await GET()).json();
    expect(projects).toHaveLength(limit);
    expect(projects.map((project: { messageLimit: number }) => project.messageLimit))
      .toEqual(Array(limit).fill(user === bob ? 2_000 : 100));
  });
});
