import { apiRequestSchemas, PLAN_LIMITS, type ApiSuccess, type Plan } from "@askwell/shared";
import { provisionAccount } from "../../../lib/accounts/provision";
import { projectError, readAccountPlan, toProject, withProjectOwner } from "../../../lib/projects/owner";
import { createServiceClient } from "../../../lib/supabase/service";

export function GET() {
  return withProjectOwner(async (client, userId) => {
    const { data, error } = await client.from("projects").select("*").order("created_at", { ascending: false }).order("id");
    if (error) throw error;
    if (!data.length) return Response.json({ projects: [] } satisfies ApiSuccess<"GET /api/projects">);

    const plan = await readAccountPlan(client, userId);
    if (!plan) throw new Error("Project owner account not found.");

    return Response.json({ projects: data.map((row) => toProject(row, plan)) } satisfies ApiSuccess<"GET /api/projects">);
  });
}

export function POST(request: Request) {
  return withProjectOwner(async (client, userId) => {
    const input = apiRequestSchemas["POST /api/projects"].safeParse({
      body: await request.json().catch(() => null),
    });
    if (!input.success) return projectError("INVALID_INPUT", "Provide a valid project name.", 400);

    let plan: Plan | null = await readAccountPlan(client, userId);
    if (!plan) {
      await provisionAccount(userId);
      plan = await readAccountPlan(client, userId);
    }
    if (!plan) throw new Error("Project owner account not found.");

    const { data, error } = await createServiceClient().rpc("create_project", {
      p_owner_id: userId,
      p_name: input.data.body.name,
      p_project_limit: PLAN_LIMITS[plan].projects,
    }).single();

    if (error?.code === "P0001" && error.message === "Project limit reached") {
      return projectError("LIMIT_REACHED", "Project limit reached.", 409);
    }
    if (error) throw error;

    return Response.json({ project: toProject(data, plan) } satisfies ApiSuccess<"POST /api/projects">, { status: 201 });
  });
}
