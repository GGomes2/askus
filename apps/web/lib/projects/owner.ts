import "server-only";

import type { Tables } from "@askwell/db";
import { PLAN_LIMITS, type ApiError, type ApiErrorCode, type Plan, type Project } from "@askwell/shared";
import { auth } from "@clerk/nextjs/server";
import { createOwnerClient } from "../supabase/owner";

export function projectError(code: ApiErrorCode, message: string, status: number) {
  return Response.json({ error: { code, message } } satisfies ApiError, { status });
}

export function projectNotFound() {
  return projectError("NOT_FOUND", "Project not found.", 404);
}

export async function withProjectOwner(
  run: (client: Awaited<ReturnType<typeof createOwnerClient>>, userId: string) => Promise<Response>,
) {
  try {
    const { userId } = await auth({ acceptsToken: "session_token" });
    if (!userId) return projectError("UNAUTHENTICATED", "Sign in to continue.", 401);

    return await run(await createOwnerClient(), userId);
  } catch {
    return projectError("INTERNAL_ERROR", "Unable to complete the project request.", 500);
  }
}

export async function readAccountPlan(client: Awaited<ReturnType<typeof createOwnerClient>>, userId: string) {
  const { data, error } = await client.from("accounts").select("plan").eq("clerk_user_id", userId).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  if (data.plan !== "free" && data.plan !== "pro") throw new Error("Invalid account plan.");
  return data.plan;
}

export function toProject(row: Tables<"projects">, plan: Plan): Project {
  return {
    id: row.id,
    name: row.name,
    publicKey: row.public_key,
    messagesUsed: row.messages_used,
    messageLimit: PLAN_LIMITS[plan].messagesPerMonth,
    periodStart: row.period_start,
    createdAt: row.created_at,
  };
}
