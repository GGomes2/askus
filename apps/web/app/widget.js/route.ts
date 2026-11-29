import widget from "../../../widget/dist/widget.json";

export const dynamic = "force-static";

export function GET() {
  return new Response(widget, {
    headers: {
      "Content-Type": "text/javascript; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "frame-ancestors 'self'",
      "Cross-Origin-Resource-Policy": "cross-origin",
    },
  });
}
