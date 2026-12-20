function approvedOrigins(setting = "") {
  const origins = new Set<string>();
  for (const value of setting.split(",")) {
    const candidate = value.trim();
    if (!/^https:\/\/[a-z\d.-]+(?::\d+)?\/?$/i.test(candidate)) continue;
    try {
      origins.add(new URL(candidate).origin);
    } catch {
      // An invalid entry never grants framing permission.
    }
  }
  return [...origins];
}

export function prepareSecurity(request: Request, env: Cloudflare.Env) {
  const path = new URL(request.url).pathname;
  const booking = path === "/book" || path === "/book/";
  const allowed = booking ? approvedOrigins(env.BOOKING_EMBED_ORIGINS) : [];
  const ancestors = booking ? ["'self'", ...allowed].join(" ") : "'none'";
  const policy = [
    "frame-ancestors " + ancestors,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ];
  // The development server injects HMR scripts. The deployed renderer supports
  // a fresh nonce and applies it to its own bootstrap and hydration scripts.
  if (!import.meta.env.DEV) {
    const nonce = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(18))));
    policy.push(
      "default-src 'self'",
      "script-src 'self' 'nonce-" + nonce + "'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data:",
      "media-src 'self' blob:",
      "connect-src 'self'",
    );
  }
  const csp = policy.join("; ");
  let renderRequest = request;
  if (request.method === "GET" || request.method === "HEAD") {
    const headers = new Headers(request.headers);
    headers.set("Content-Security-Policy", csp);
    headers.delete("Content-Security-Policy-Report-Only");
    renderRequest = new Request(request, { headers });
  }
  function apply(response: Response) {
    const result = new Response(response.body, response);
    result.headers.set("Content-Security-Policy", csp);
    if (!allowed.length) result.headers.set("X-Frame-Options", booking ? "SAMEORIGIN" : "DENY");
    else result.headers.delete("X-Frame-Options");
    result.headers.set("X-Content-Type-Options", "nosniff");
    result.headers.set("Referrer-Policy", "no-referrer");
    result.headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    if (path === "/" || booking || path.startsWith("/admin") || path.startsWith("/api/")
        || result.headers.get("Content-Type")?.includes("text/html")) {
      result.headers.set("Cache-Control", "private, no-store, max-age=0");
    }
    return result;
  }
  return { request: renderRequest, apply };
}
