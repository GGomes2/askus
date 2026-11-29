import { apiRequestSchemas, type ApiSuccess } from "@askwell/shared";
import { projectError, projectNotFound, readAccountPlan, toProject, withProjectOwner } from "../../../../lib/projects/owner";

type ProjectContext = { params: Promise<{ id: string }> };

export function PATCH(request: Request, { params }: ProjectContext) {
  return withProjectOwner(async (client, userId) => {
    const input = apiRequestSchemas["PATCH /api/projects/:id"].safeParse({
      params: await params,
      body: await request.json().catch(() => null),
    });
    if (!input.success) return projectError("INVALID_INPUT", "Provide a valid project ID and name.", 400);

    const plan = await readAccountPlan(client, userId);
    if (!plan) return projectNotFound();

    const { data, error } = await client.from("projects")
      .update({ name: input.data.body.name })
      .eq("id", input.data.params.id)
      .select()
      .maybeSingle();
    if (error) throw error;
    if (!data) return projectNotFound();

    return Response.json({ project: toProject(data, plan) } satisfies ApiSuccess<"PATCH /api/projects/:id">);
  });
}

export function DELETE(_request: Request, { params }: ProjectContext) {
  return withProjectOwner(async (client) => {
    const input = apiRequestSchemas["DELETE /api/projects/:id"].safeParse({ params: await params });
    if (!input.success) return projectError("INVALID_INPUT", "Provide a valid project ID.", 400);

    const { data, error } = await client.from("projects").delete().eq("id", input.data.params.id).select("id").maybeSingle();
    if (error) throw error;
    if (!data) return projectNotFound();

    return new Response(null, { status: 204 });
  });
}
