import { NextResponse, type NextRequest } from "next/server";

/**
 * Per-request Content-Security-Policy with a fresh nonce (Next.js 16 "proxy", formerly middleware).
 *
 * Scripts: only the app's own files and scripts carrying this request's nonce ('strict-dynamic' lets those
 * load their chunks). There is no 'unsafe-inline' and no 'unsafe-eval' in production, so an injected <script>
 * or inline event handler does not run.
 *
 * Styles: 'unsafe-inline' is kept for styles only. React renders style="" attributes, and CodeMirror and the
 * schema map insert <style> elements at runtime; none of that can carry a nonce. Style injection cannot execute
 * script, and the rest of the policy (no external hosts, no framing, forms and base pinned) limits what it can do.
 *
 * Everything is same-origin: the browser only ever talks to this host (the API is reached through the /api rewrite),
 * so connect-src/img-src/font-src need no external hosts.
 */
export function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const dev = process.env.NODE_ENV === "development";
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "connect-src 'self'" + (dev ? " ws: wss:" : ""),
    "worker-src 'self' blob:", // the schema map's layout engine runs in a worker
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
  // Only meaningful (and only honoured) over HTTPS; sent when the TLS-terminating proxy says the request was HTTPS.
  if (request.headers.get("x-forwarded-proto") === "https") response.headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  return response;
}

export const config = {
  matcher: [
    {
      // Pages only: not the API rewrite, static assets, images or prefetches.
      source: "/((?!api|_next/static|_next/image|favicon.ico).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
