import { apiRequestSchemas, type ApiError, type ApiErrorCode } from "@askwell/shared";
import { readWidgetConfig } from "../../../../lib/widget-config/read";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Cache-Control": "no-store",
};

function configError(code: ApiErrorCode, message: string, status: number) {
  return Response.json({ error: { code, message } } satisfies ApiError, { headers, status });
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const input = apiRequestSchemas["GET /api/widget/config"].safeParse({ query: Object.fromEntries(params) });
  if (!input.success || params.getAll("key").length !== 1) {
    return configError("INVALID_INPUT", "Provide a valid widget key.", 400);
  }

  try {
    const config = await readWidgetConfig(input.data.query.key);
    if (!config) return configError("NOT_FOUND", "Widget not found.", 404);
    return Response.json(config, { headers });
  } catch {
    return configError("INTERNAL_ERROR", "Unable to load the widget configuration.", 500);
  }
}

export function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: { ...headers, Allow: "GET, HEAD, OPTIONS", "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS" },
  });
}
